/**
 * Demo data seed.
 *
 * Every record here is clearly marked `isDemo: true` and represents a
 * fictional program. No real organizations, deadlines, prizes or winners
 * are implied. This exists to exercise the schema and UI end-to-end —
 * including the "Unknown / not specified" states, which are just as
 * important to demonstrate as the fully-populated ones (see project rule:
 * never convert missing information into "free" or "fully funded").
 *
 * Replace/extend with real, source-attributed opportunities via the admin
 * review flow — see docs/INGESTION.md (Phase 5).
 */

import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

function daysFromNow(days: number): Date {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  d.setUTCHours(23, 59, 0, 0);
  return d;
}

async function upsertOrg(params: {
  slug: string;
  name: string;
  description: string;
  type: string;
  website: string;
  verified?: boolean;
}) {
  return prisma.organization.upsert({
    where: { slug: params.slug },
    update: {},
    create: { ...params, verified: params.verified ?? true },
  });
}

async function upsertTags(names: string[]) {
  const tags = [];
  for (const name of names) {
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    tags.push(
      await prisma.tag.upsert({
        where: { slug },
        update: {},
        create: { slug, name },
      }),
    );
  }
  return tags;
}

async function main() {
  console.log("Seeding demo data...");

  // -- Organizations ---------------------------------------------------
  const globalInnovationBody = await upsertOrg({
    slug: "global-innovation-council-demo",
    name: "Global Innovation Council (DEMO)",
    description:
      "A fictional international nonprofit used for demo purposes — supports early-stage innovators through competitions and fellowships.",
    type: "International organization",
    website: "https://example.org/gic",
  });

  const openLearnFoundation = await upsertOrg({
    slug: "openlearn-foundation-demo",
    name: "OpenLearn Foundation (DEMO)",
    description:
      "A fictional education nonprofit used for demo purposes — runs free technical training programs.",
    type: "Nonprofit",
    website: "https://example.org/openlearn",
  });

  const northfieldUniversity = await upsertOrg({
    slug: "northfield-university-demo",
    name: "Northfield University (DEMO)",
    description:
      "A fictional university used for demo purposes — offers international graduate scholarships.",
    type: "University",
    website: "https://example.org/northfield",
  });

  const civicVenturesLab = await upsertOrg({
    slug: "civic-ventures-lab-demo",
    name: "Civic Ventures Lab (DEMO)",
    description:
      "A fictional accelerator used for demo purposes — backs early-stage civic-tech startups.",
    type: "Accelerator",
    website: "https://example.org/civicventures",
    verified: false,
  });

  // -- Opportunity 1: fully-funded international hackathon -------------
  const hackathonTags = await upsertTags([
    "AI",
    "Hackathon",
    "International",
    "Students",
    "Fully Funded",
  ]);

  const hackathon = await prisma.opportunity.upsert({
    where: { slug: "global-ai-for-good-hackathon-demo" },
    update: {},
    create: {
      slug: "global-ai-for-good-hackathon-demo",
      title: "Global AI for Good Hackathon (DEMO)",
      organizationId: globalInnovationBody.id,
      type: "HACKATHON",
      subcategory: "AI / Social impact",
      description:
        "A fictional 48-hour international hackathon where teams build AI prototypes addressing a social-good theme. Finalists are flown to a live final event.",
      isDemo: true,
      country: "Greece",
      city: "Athens",
      isGlobal: true,
      format: "PHYSICAL",
      officialWebsite: "https://example.org/gic/hackathon",
      applicationUrl: "https://example.org/gic/hackathon/apply",
      sourceUrl: "https://example.org/gic/hackathon",
      sourceType: "OFFICIAL_ORGANIZATION",
      dateLastVerified: new Date(),
      applicationOpenDate: daysFromNow(-20),
      applicationDeadline: daysFromNow(4),
      selectionAnnouncementDate: daysFromNow(11),
      programStartDate: daysFromNow(25),
      programEndDate: daysFromNow(27),
      feeStatus: "FREE",
      fundingStatus: "FULLY_FUNDED",
      fundingNotes:
        "Organizer confirms travel, accommodation and meals are covered for all finalist teams.",
      prizeAmount: 10000,
      prizeCurrency: "USD",
      prizeSummary: "$10,000 grand prize + mentorship program",
      eligibilitySummary: "Ages 18-30 · International · Teams of 2-5",
      opportunityScore: 92,
      completenessScore: 88,
      verificationStatus: "VERIFIED",
      tags: { create: hackathonTags.map((t) => ({ tagId: t.id })) },
      eligibilityFacets: {
        create: [
          { label: "Age", value: "18–30", sortOrder: 0 },
          { label: "Nationality", value: "Open internationally", sortOrder: 1 },
          { label: "Education", value: "Students and early-career professionals", sortOrder: 2 },
          { label: "Team", value: "Teams of 2–5", sortOrder: 3 },
          { label: "Field", value: "Technology / AI", sortOrder: 4 },
        ],
      },
      coverageItems: {
        create: [
          { key: "travel", label: "International travel", status: "COVERED", sortOrder: 0 },
          { key: "accommodation", label: "Accommodation", status: "COVERED", sortOrder: 1 },
          { key: "meals", label: "Meals", status: "COVERED", sortOrder: 2 },
          { key: "local_transport", label: "Local transportation", status: "COVERED", sortOrder: 3 },
          { key: "visa", label: "Visa costs", status: "UNKNOWN", sortOrder: 4 },
          { key: "insurance", label: "Insurance", status: "UNKNOWN", sortOrder: 5 },
        ],
      },
      benefits: {
        create: [
          { label: "Mentorship", sortOrder: 0 },
          { label: "Networking with international judges", sortOrder: 1 },
          { label: "Certificate of participation", sortOrder: 2 },
          { label: "Prize money for winning team", sortOrder: 3 },
        ],
      },
      requiredMaterials: {
        create: [
          { label: "Team registration form", required: true, sortOrder: 0 },
          { label: "Short project idea (200 words)", required: true, sortOrder: 1 },
          { label: "GitHub profile (optional)", required: false, sortOrder: 2 },
        ],
      },
      timelineEvents: {
        create: [
          { label: "Applications open", date: daysFromNow(-20), sortOrder: 0 },
          { label: "Application deadline", date: daysFromNow(4), sortOrder: 1 },
          { label: "Selection announced", date: daysFromNow(11), sortOrder: 2 },
          { label: "Hackathon", date: daysFromNow(25), sortOrder: 3 },
          { label: "Final event / awards", date: daysFromNow(27), sortOrder: 4 },
        ],
      },
      applicationSteps: {
        create: [
          { label: "Register your team on the official site", sortOrder: 0 },
          { label: "Submit a short project idea", sortOrder: 1 },
          { label: "Wait for selection announcement", sortOrder: 2 },
          { label: "Confirm attendance and travel details", sortOrder: 3 },
        ],
      },
      bestSuitedFor: {
        create: [
          { label: "University students", sortOrder: 0 },
          { label: "Early-career AI builders", sortOrder: 1 },
          { label: "International applicants", sortOrder: 2 },
        ],
      },
      warnings: {
        create: [
          { label: "Physical attendance in Athens is required for finalists", sortOrder: 0 },
          { label: "A valid passport is required; visa support is not confirmed", sortOrder: 1 },
        ],
      },
      scoreFactors: {
        create: [
          { label: "Fully funded", impact: "positive", weight: 20, sortOrder: 0 },
          { label: "No application fee", impact: "positive", weight: 15, sortOrder: 1 },
          { label: "International travel covered", impact: "positive", weight: 15, sortOrder: 2 },
          { label: "Strong institutional organizer", impact: "positive", weight: 10, sortOrder: 3 },
          { label: "Highly competitive, limited slots", impact: "negative", weight: -8, sortOrder: 4 },
        ],
      },
      evidence: {
        create: [
          {
            fieldName: "fundingStatus",
            sourceUrl: "https://example.org/gic/hackathon",
            sourceLabel: "Official hackathon page",
            excerpt: "\"Selected finalist teams will have travel, accommodation and meals covered.\"",
            confidence: "HIGH",
          },
          {
            fieldName: "applicationDeadline",
            sourceUrl: "https://example.org/gic/hackathon",
            sourceLabel: "Official hackathon page",
            excerpt: "\"Applications close on the date listed above.\"",
            confidence: "HIGH",
          },
        ],
      },
      winners: {
        create: [
          {
            year: new Date().getUTCFullYear() - 1,
            winnerName: "Team Example (DEMO)",
            team: "3 members",
            country: "Kenya",
            project: "CropSense (DEMO)",
            projectDescription:
              "Fictional demo project: a low-bandwidth crop-disease detection tool for smallholder farmers.",
            prize: "$10,000",
            sourceUrl: "https://example.org/gic/hackathon/2025-winners",
          },
        ],
      },
    },
  });

  // -- Opportunity 2: free training, funding unspecified ---------------
  const trainingTags = await upsertTags(["Cybersecurity", "Training", "Online", "Certificate"]);

  await prisma.opportunity.upsert({
    where: { slug: "applied-cybersecurity-bootcamp-demo" },
    update: {},
    create: {
      slug: "applied-cybersecurity-bootcamp-demo",
      title: "Applied Cybersecurity Bootcamp (DEMO)",
      organizationId: openLearnFoundation.id,
      type: "TRAINING",
      subcategory: "Cybersecurity",
      description:
        "A fictional free, fully online 6-week cybersecurity training program with a certificate on completion.",
      isDemo: true,
      country: null,
      city: null,
      isGlobal: true,
      format: "ONLINE",
      officialWebsite: "https://example.org/openlearn/cyberbootcamp",
      applicationUrl: "https://example.org/openlearn/cyberbootcamp/apply",
      sourceUrl: "https://example.org/openlearn/cyberbootcamp",
      sourceType: "OFFICIAL_ORGANIZATION",
      dateLastVerified: new Date(),
      applicationOpenDate: daysFromNow(-10),
      applicationDeadline: daysFromNow(18),
      programStartDate: daysFromNow(30),
      programEndDate: daysFromNow(72),
      feeStatus: "FREE",
      // Funding intentionally UNKNOWN: the source does not discuss stipends,
      // travel, or any monetary support — this is a self-paced online course.
      fundingStatus: "UNKNOWN",
      fundingNotes: "Source does not mention stipends or additional support; likely not applicable for an online-only program.",
      eligibilitySummary: "Open to all · No prior experience required",
      opportunityScore: 74,
      completenessScore: 70,
      verificationStatus: "VERIFIED",
      tags: { create: trainingTags.map((t) => ({ tagId: t.id })) },
      eligibilityFacets: {
        create: [
          { label: "Age", value: "16+", sortOrder: 0 },
          { label: "Nationality", value: "Open internationally", sortOrder: 1 },
          { label: "Experience", value: "No prior experience required", sortOrder: 2 },
        ],
      },
      coverageItems: {
        create: [
          { key: "travel", label: "Travel", status: "NOT_COVERED", note: "Fully online program", sortOrder: 0 },
          { key: "internet", label: "Internet/data support", status: "UNKNOWN", sortOrder: 1 },
          { key: "certificate", label: "Certificate on completion", status: "COVERED", sortOrder: 2 },
        ],
      },
      benefits: {
        create: [
          { label: "Certificate of completion", sortOrder: 0 },
          { label: "Access to instructor office hours", sortOrder: 1 },
        ],
      },
      requiredMaterials: {
        create: [{ label: "Short application form", required: true, sortOrder: 0 }],
      },
      timelineEvents: {
        create: [
          { label: "Applications open", date: daysFromNow(-10), sortOrder: 0 },
          { label: "Application deadline", date: daysFromNow(18), sortOrder: 1 },
          { label: "Program starts", date: daysFromNow(30), sortOrder: 2 },
          { label: "Program ends", date: daysFromNow(72), sortOrder: 3 },
        ],
      },
      applicationSteps: {
        create: [
          { label: "Complete the short application form", sortOrder: 0 },
          { label: "Receive confirmation and onboarding email", sortOrder: 1 },
        ],
      },
      bestSuitedFor: {
        create: [
          { label: "Beginners exploring cybersecurity", sortOrder: 0 },
          { label: "Career switchers", sortOrder: 1 },
        ],
      },
      warnings: {
        create: [{ label: "Self-paced but has weekly live sessions in UTC evenings", sortOrder: 0 }],
      },
      scoreFactors: {
        create: [
          { label: "No cost to join", impact: "positive", weight: 15, sortOrder: 0 },
          { label: "Fully online, globally accessible", impact: "positive", weight: 10, sortOrder: 1 },
          { label: "No monetary support confirmed", impact: "negative", weight: -5, sortOrder: 2 },
        ],
      },
      evidence: {
        create: [
          {
            fieldName: "feeStatus",
            sourceUrl: "https://example.org/openlearn/cyberbootcamp",
            sourceLabel: "Official program page",
            excerpt: "\"This program is free to join.\"",
            confidence: "HIGH",
          },
        ],
      },
    },
  });

  // -- Opportunity 3: scholarship, paid application fee -----------------
  const scholarshipTags = await upsertTags(["Scholarship", "Graduate", "Europe"]);

  await prisma.opportunity.upsert({
    where: { slug: "northfield-graduate-scholarship-demo" },
    update: {},
    create: {
      slug: "northfield-graduate-scholarship-demo",
      title: "Northfield International Graduate Scholarship (DEMO)",
      organizationId: northfieldUniversity.id,
      type: "SCHOLARSHIP",
      subcategory: "Graduate study",
      description:
        "A fictional partial scholarship covering tuition for admitted international graduate students in STEM fields.",
      isDemo: true,
      country: "Netherlands",
      city: "Northfield (fictional)",
      isGlobal: false,
      format: "PHYSICAL",
      officialWebsite: "https://example.org/northfield/scholarship",
      applicationUrl: "https://example.org/northfield/scholarship/apply",
      sourceUrl: "https://example.org/northfield/scholarship",
      sourceType: "UNIVERSITY",
      dateLastVerified: daysFromNow(-3),
      applicationDeadline: daysFromNow(45),
      programStartDate: daysFromNow(200),
      feeStatus: "PAID",
      applicationFeeAmount: 50,
      applicationFeeCurrency: "USD",
      fundingStatus: "PARTIALLY_FUNDED",
      fundingNotes: "Covers 60% of tuition. Living costs and travel are the student's responsibility.",
      eligibilitySummary: "Admitted graduate students in STEM · International applicants",
      opportunityScore: 68,
      completenessScore: 80,
      verificationStatus: "VERIFIED",
      tags: { create: scholarshipTags.map((t) => ({ tagId: t.id })) },
      eligibilityFacets: {
        create: [
          { label: "Education", value: "Must have an offer of admission to a Northfield graduate program", sortOrder: 0 },
          { label: "Field", value: "STEM disciplines only", sortOrder: 1 },
          { label: "Nationality", value: "International students (non-Dutch)", sortOrder: 2 },
        ],
      },
      coverageItems: {
        create: [
          { key: "tuition", label: "Tuition", status: "COVERED", note: "60% coverage only", sortOrder: 0 },
          { key: "accommodation", label: "Accommodation", status: "NOT_COVERED", sortOrder: 1 },
          { key: "travel", label: "Travel", status: "NOT_COVERED", sortOrder: 2 },
        ],
      },
      requiredMaterials: {
        create: [
          { label: "Transcript", required: true, sortOrder: 0 },
          { label: "Motivation letter", required: true, sortOrder: 1 },
          { label: "Two recommendation letters", required: true, sortOrder: 2 },
        ],
      },
      timelineEvents: {
        create: [
          { label: "Application deadline", date: daysFromNow(45), sortOrder: 0 },
          { label: "Program starts", date: daysFromNow(200), sortOrder: 1 },
        ],
      },
      bestSuitedFor: {
        create: [{ label: "Admitted international STEM graduate students", sortOrder: 0 }],
      },
      warnings: {
        create: [
          { label: "Requires an existing admission offer before applying", sortOrder: 0 },
          { label: "Non-refundable $50 application fee", sortOrder: 1 },
        ],
      },
      scoreFactors: {
        create: [
          { label: "Partial tuition funding", impact: "positive", weight: 10, sortOrder: 0 },
          { label: "Application fee required", impact: "negative", weight: -5, sortOrder: 1 },
          { label: "Requires prior admission offer", impact: "negative", weight: -5, sortOrder: 2 },
        ],
      },
    },
  });

  // -- Opportunity 4: accelerator, needs review (lower confidence) ------
  const accelTags = await upsertTags(["Accelerator", "Civic Tech", "Startups"]);

  await prisma.opportunity.upsert({
    where: { slug: "civic-ventures-accelerator-demo" },
    update: {},
    create: {
      slug: "civic-ventures-accelerator-demo",
      title: "Civic Ventures Accelerator Cohort (DEMO)",
      organizationId: civicVenturesLab.id,
      type: "ACCELERATOR",
      subcategory: "Civic tech",
      description:
        "A fictional 12-week accelerator for early-stage civic-tech startups. Program details were only partially available at time of discovery.",
      isDemo: true,
      country: null,
      city: null,
      isGlobal: true,
      format: "HYBRID",
      officialWebsite: "https://example.org/civicventures",
      applicationUrl: "https://example.org/civicventures/apply",
      sourceUrl: "https://example.org/civicventures",
      sourceType: "PUBLIC_DIRECTORY",
      dateLastVerified: daysFromNow(-30),
      applicationDeadline: daysFromNow(9),
      feeStatus: "UNKNOWN",
      fundingStatus: "UNKNOWN",
      eligibilitySummary: "Early-stage founders (details unconfirmed)",
      opportunityScore: null,
      completenessScore: 35,
      verificationStatus: "NEEDS_REVIEW",
      tags: { create: accelTags.map((t) => ({ tagId: t.id })) },
      eligibilityFacets: {
        create: [{ label: "Stage", value: "Early-stage (pre-seed to seed)", sortOrder: 0 }],
      },
      coverageItems: {
        create: [
          { key: "equity", label: "Equity investment", status: "UNKNOWN", sortOrder: 0 },
          { key: "mentorship", label: "Mentorship", status: "COVERED", sortOrder: 1 },
        ],
      },
      warnings: {
        create: [
          { label: "Discovered via a third-party directory — key details are unverified", sortOrder: 0 },
        ],
      },
    },
  });

  console.log("Seed complete.");
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
