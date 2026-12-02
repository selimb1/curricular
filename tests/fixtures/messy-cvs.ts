export interface MessyCvFixture {
  id: string;
  filename: string;
  kind: "text" | "corrupted-pdf" | "empty-docx" | "valid-docx";
  content: string;
  expectDegraded?: boolean;
}

export const MESSY_CV_FIXTURES: MessyCvFixture[] = [
  {
    id: "01",
    filename: "01-swe-backend-clean.txt",
    kind: "text",
    content: `Alex Rivera
alex.rivera@example.com | +1 415 555 0192 | linkedin.com/in/alexrivera | github.com/arivera

SUMMARY
Senior Backend Engineer with 7 years building distributed Go and TypeScript services.

EXPERIENCE
Senior Software Engineer | Stripe | Jan 2022 - Present
- Architected idempotent webhook pipeline handling 45,000 requests/sec with 99.99% uptime.
- Reduced p99 checkout latency by 38% by migrating hot-path queries to Redis read-through cache.

Software Engineer | Datadog | Jun 2019 - Dec 2021
- Built ingestion workers in Go processing 1.2M metrics/min across 3 regions.

EDUCATION
B.S. Computer Science | UC Berkeley | 2015 - 2019

SKILLS
Go, TypeScript, PostgreSQL, Redis, Kafka, Kubernetes, Terraform`,
  },
  {
    id: "02",
    filename: "02-ml-engineer-messy-headers.txt",
    kind: "text",
    content: `PRIYA NAIR
priya.nair@mlmail.io   |   github.com/priyanair
Profile
ML Engineer specializing in LLM evaluation and retrieval pipelines.
Work Experience
ML Engineer @ ScaleAI — Mar 2023 – Present
* Built automated eval harness reducing regression triage time by 50%.
* Fine-tuned embedding models improving recall@10 by 14%.
Research Intern at Mila — May 2022 – Aug 2022
* Implemented PyTorch training loop for contrastive text-code alignment.
Academics
M.Sc. Machine Learning, McGill University, 2021 - 2023
Tech Stack
Python, PyTorch, HuggingFace, Vector DBs, SQL, Docker`,
  },
  {
    id: "03",
    filename: "03-pm-no-metrics.txt",
    kind: "text",
    content: `Jordan Lee
jordan.lee@pm.dev
Summary: Product Manager focused on B2B SaaS onboarding and activation.
Experience
Product Manager | Acme Cloud | 2021 - Present
- Led cross-functional squad to redesign onboarding flow.
- Conducted user interviews and wrote PRDs for billing integration.
Education
MBA, Northwestern University, 2021
Skills: Product Strategy, SQL, Figma, Amplitude, Jira`,
  },
  {
    id: "04",
    filename: "04-designer-emoji-heavy.txt",
    kind: "text",
    content: `Maya Lin ✨
maya@design.studio | +44 7700 900077
About Me
Product Designer crafting accessible design systems 🚀.
Employment History
Senior Product Designer | Monzo | 2020 - Present
▪ Designed accessible card-freeze flow used by 4M+ customers.
▪ Built Figma token library cutting design-to-dev handoff time by 30%.
Qualifications
BA Graphic Design, Central Saint Martins, 2018
Core Competencies
Figma, Design Systems, Accessibility, Prototyping, User Research`,
  },
  {
    id: "05",
    filename: "05-first-person-pronouns.txt",
    kind: "text",
    content: `Carlos Mendez
carlos@dev.ar
SUMMARY
I am a full-stack developer who loves building fast web apps.
EXPERIENCE
Full Stack Developer | Mercado Libre | Jan 2021 - Present
- I built the checkout microservice in Node.js and React.
- We improved conversion by 12% after optimizing LCP.
EDUCATION
Universidad de Buenos Aires | B.S. Information Systems | 2016 - 2020
SKILLS
JavaScript, React, Node.js, PostgreSQL, AWS`,
  },
  {
    id: "06",
    filename: "06-pipe-table-artifacts.txt",
    kind: "text",
    content: `Hannah Kim
hannah.kim@cloud.io
SUMMARY
Site Reliability Engineer focused on Kubernetes and observability.
EXPERIENCE
SRE | Cloudflare | 2022 - Present
- Automated cluster upgrades ||| zero downtime across 40+ edge PoPs.
- Cut alert noise by 60% using Prometheus recording rules.
SKILLS
Kubernetes, Prometheus, Grafana, Go, Linux, Terraform`,
  },
  {
    id: "07",
    filename: "07-missing-dates-experience.txt",
    kind: "text",
    content: `Liam O'Connor
liam@oconnor.ie
EXPERIENCE
Frontend Engineer | Intercom
- Shipped accessible rich-text composer in React and TypeScript.
- Improved bundle size by 28% via route-level code splitting.
EDUCATION
Trinity College Dublin, B.A. Computer Science
SKILLS
React, TypeScript, CSS, Jest, Playwright, GraphQL`,
  },
  {
    id: "08",
    filename: "08-keyword-stuffed-skills.txt",
    kind: "text",
    content: `Samir Patel
samir@patel.io
EXPERIENCE
Software Engineer | FinTech Corp | 2021 - 2024
- Maintained legacy Java billing service.
SKILLS
Java, Python, Go, Rust, C++, C#, Ruby, PHP, Swift, Kotlin, Scala, Elixir, React, Angular, Vue, Svelte, Next.js, Nuxt, Django, Flask, FastAPI, Spring, Rails, Docker, Kubernetes, AWS, GCP, Azure, Terraform, Ansible, Jenkins, GitHub Actions, Kafka, RabbitMQ, Redis, MongoDB, PostgreSQL, MySQL, GraphQL`,
  },
  {
    id: "09",
    filename: "09-missing-contact-email.txt",
    kind: "text",
    content: `Elena Rostova
San Francisco, CA
EXPERIENCE
Data Engineer | Snowflake | 2021 - Present
- Built dbt pipelines processing 10TB/day with 99.9% SLA.
SKILLS
SQL, dbt, Python, Airflow, Snowflake, Spark`,
  },
  {
    id: "10",
    filename: "10-all-caps-noise.txt",
    kind: "text",
    content: `DAVID CHEN
david.chen@infra.org | github.com/dchen
EXECUTIVE SUMMARY
INFRASTRUCTURE ENGINEER WITH 5 YEARS EXPERIENCE IN DISTRIBUTED STORAGE.
WORK EXPERIENCE
STAFF ENGINEER | DATABRICKS | 2020 - PRESENT
- OPTIMIZED PARQUET COMPACTION REDUCING S3 STORAGE COSTS BY $180K/YEAR.
EDUCATION
STANFORD UNIVERSITY | M.S. CS | 2018
SKILLS
C++, Rust, Distributed Systems, S3, Spark, Linux`,
  },
  {
    id: "11",
    filename: "11-projects-only-bootcamp.txt",
    kind: "text",
    content: `Sofia Gomez
sofia.gomez@gmail.com | github.com/sofiag
PROJECTS
Curricumax Clone | https://github.com/sofiag/cv-app
- Built Next.js and Supabase resume analyzer with 100% TypeScript coverage.
EDUCATION
Coding Bootcamp Certificate, 2024
SKILLS
TypeScript, React, Next.js, Tailwind CSS, Supabase, PostgreSQL`,
  },
  {
    id: "12",
    filename: "12-no-section-headers.txt",
    kind: "text",
    content: `Marcus Vance
marcus.vance@email.com
Worked at Google from 2019 to 2023 on Chrome DevTools.
Built performance flamegraph renderer in TypeScript.
Graduated from MIT in 2019. Knows TypeScript, C++, WebAssembly.`,
  },
  {
    id: "13",
    filename: "13-international-accents.txt",
    kind: "text",
    content: `José María Núñez
jose.nunez@tech.es | +34 600 123 456
SUMMARY
Engineering Manager leading 3 platform squads across Madrid and London.
EXPERIENCE
Engineering Manager | Cabify | Feb 2021 - Present
- Scaled dispatch API to 12,000 req/s while reducing cloud spend by 22%.
EDUCATION
Universidad Politécnica de Madrid | M.Sc. Software Engineering | 2016
SKILLS
Go, Python, Kubernetes, Kafka, Team Leadership, System Design`,
  },
  {
    id: "14",
    filename: "14-overly-long-bullets.txt",
    kind: "text",
    content: `Nadia Kowalski
nadia@example.com
EXPERIENCE
Senior PM | Atlassian | 2020 - Present
- Collaborated extensively across engineering, design, legal, marketing, and customer success teams over four quarters to plan, scope, test, iterate, and launch an enterprise permissions governance console that enabled large Fortune 500 organizations to audit user access logs and enforce SSO policies across multiple business units.
SKILLS
Product Management, Enterprise SaaS, SSO, Analytics, Roadmapping, SQL`,
  },
  {
    id: "15",
    filename: "15-short-sparse-cv.txt",
    kind: "text",
    content: `Tomás Silva
tomas@silva.dev
SKILLS
Python, FastAPI, Docker`,
  },
  {
    id: "16",
    filename: "16-unicode-dashes-bullets.txt",
    kind: "text",
    content: `Rachel Green
rachel.green@ux.co
SUMMARY
UX Researcher with 6 years in fintech and developer tools.
EXPERIENCE
Staff UX Researcher — Plaid — Jan 2021 — Current
‣ Led 40+ usability studies informing API onboarding redesign, lifting activation by 19%.
EDUCATION
University of Washington — M.S. Human Centered Design — 2018
SKILLS
Usability Testing, Survey Design, SQL, FigJam, Mixed-Methods Research`,
  },
  {
    id: "17",
    filename: "17-valid-docx-fixture.docx",
    kind: "valid-docx",
    content: `Noah Takahashi
noah.takahashi@mlops.ai | linkedin.com/in/noaht

SUMMARY
MLOps Engineer automating GPU training clusters and model serving.

EXPERIENCE
MLOps Engineer | Anthropic Partner | Jan 2022 - Present
- Automated vLLM inference autoscaling cutting GPU idle cost by 34%.
- Built CI/CD model evaluation gate catching 95% of regressions pre-deploy.

EDUCATION
B.S. Computer Engineering | University of Waterloo | 2017 - 2021

SKILLS
Python, Kubernetes, PyTorch, vLLM, Terraform, Prometheus`,
  },
  {
    id: "18",
    filename: "18-corrupted-pdf.pdf",
    kind: "corrupted-pdf",
    content: "%PDF-1.4\n%corrupted-binary-garbage-no-xref-no-pages\n%%EOF",
    expectDegraded: true,
  },
  {
    id: "19",
    filename: "19-corrupted-docx.docx",
    kind: "empty-docx",
    content: "PK\x03\x04not-a-real-docx-archive",
    expectDegraded: true,
  },
  {
    id: "20",
    filename: "20-blank-text.txt",
    kind: "text",
    content: "   \n\n   ",
    expectDegraded: false,
  },
];
