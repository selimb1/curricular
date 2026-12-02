import { NextResponse } from "next/server";
import { z } from "zod";
import { trackFunnelEvent } from "@/lib/analytics/funnel";
import { CanonicalCVSchema, TemplateIdSchema } from "@/lib/cv/schema";
import { checkServerEntitlement } from "@/lib/entitlements";
import { exportCvToDocx } from "@/lib/export/docx";
import { exportCvToPdf } from "@/lib/export/pdf";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const ExportRequestSchema = z.object({
  format: z.enum(["pdf", "docx"]),
  templateId: TemplateIdSchema.optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const entitlement = await checkServerEntitlement(supabase, user.id, "export");
  if (!entitlement.allowed) {
    await trackFunnelEvent(supabase, {
      userId: user.id,
      eventName: "paywall_viewed",
      metadata: { trigger: "export" },
    });
    return NextResponse.json(
      {
        error: entitlement.reason ?? "Upgrade required to export.",
        code: "PAYWALL_REQUIRED",
        paywallUrl: "/pricing",
      },
      { status: 402 }
    );
  }

  const body = await request.json();
  const parsed = ExportRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid export request" }, { status: 400 });
  }

  const { data: cvRow, error } = await supabase
    .from("cvs")
    .select("parsed_json, template_id")
    .eq("id", id)
    .single();

  if (error || !cvRow) {
    return NextResponse.json({ error: "CV not found" }, { status: 404 });
  }

  const canonical = CanonicalCVSchema.parse(cvRow.parsed_json);
  const templateId =
    parsed.data.templateId ?? TemplateIdSchema.parse(cvRow.template_id);
  const safeBaseName = (canonical.contact.fullName || "curricumax-cv")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

  await trackFunnelEvent(supabase, {
    userId: user.id,
    eventName: "export_done",
    metadata: { format: parsed.data.format, templateId },
  });

  if (parsed.data.format === "pdf") {
    const pdfBuffer = await exportCvToPdf(canonical, templateId);
    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${safeBaseName}.pdf"`,
      },
    });
  }

  const docxBuffer = await exportCvToDocx(canonical, templateId);
  return new NextResponse(new Uint8Array(docxBuffer), {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "Content-Disposition": `attachment; filename="${safeBaseName}.docx"`,
    },
  });
}
