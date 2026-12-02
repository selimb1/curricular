import { NextResponse } from "next/server";
import { z } from "zod";
import { trackFunnelEvent } from "@/lib/analytics/funnel";
import { CanonicalCVSchema, TemplateIdSchema } from "@/lib/cv/schema";
import { checkServerEntitlement } from "@/lib/entitlements";
import { exportCvToDocx } from "@/lib/export/docx";
import { exportCvToPdf } from "@/lib/export/pdf";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const ExportTailoredSchema = z.object({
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
      metadata: { trigger: "tailored_export" },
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
  const parsed = ExportTailoredSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid export request" }, { status: 400 });
  }

  const { data: run, error } = await supabase
    .from("tailoring_runs")
    .select("tailored_json, template_id")
    .eq("id", id)
    .single();

  if (error || !run) {
    return NextResponse.json({ error: "Tailoring run not found" }, { status: 404 });
  }

  const canonical = CanonicalCVSchema.parse(run.tailored_json);
  const templateId =
    parsed.data.templateId ?? TemplateIdSchema.parse(run.template_id);

  await trackFunnelEvent(supabase, {
    userId: user.id,
    eventName: "export_done",
    metadata: { format: parsed.data.format, templateId, tailored: true },
  });

  if (parsed.data.format === "pdf") {
    const pdfBuffer = await exportCvToPdf(canonical, templateId);
    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": 'attachment; filename="curricumax-tailored-cv.pdf"',
      },
    });
  }

  const docxBuffer = await exportCvToDocx(canonical, templateId);
  return new NextResponse(new Uint8Array(docxBuffer), {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "Content-Disposition": 'attachment; filename="curricumax-tailored-cv.docx"',
    },
  });
}
