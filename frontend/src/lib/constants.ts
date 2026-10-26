export const OPPORTUNITY_TYPES = [
  "Scholarships", "Fellowships", "Grants", "Hackathons", "Pitch Competitions", "Innovation Competitions",
  "Startup Competitions", "Business Challenges", "Incubators", "Accelerators", "Bootcamps",
  "Training Programs", "Conferences", "Summits", "Awards", "Internships", "Volunteering",
  "Research Opportunities", "Entrepreneurship Programs", "Exchange Programs",
] as const;

export const COMPETITION_TYPES = [
  "Hackathons", "Pitch Competitions", "Innovation Competitions", "Startup Competitions", "Business Challenges", "Awards",
];

export const SCOPES = ["Country", "Continental", "International"] as const;
export const FORMATS = ["Online", "In-person", "Hybrid"] as const;
export const CONTINENTS = ["Africa", "Asia", "Europe", "North America", "South America", "Oceania", "Global"];
export const COMPETITIVENESS_LEVELS = ["Low", "Moderate", "High", "Very High", "Unknown"] as const;
export const ACADEMIC_LEVELS = [
  "High school", "Undergraduate", "Graduate", "Postgraduate", "PhD", "Early career", "Professional",
];
export const PROJECT_STAGES = ["Idea", "Prototype", "MVP", "Early traction", "Growth", "Scale"];
export const APPLICATION_STATUSES = [
  "Interested", "Planning", "Preparing", "Applied", "Shortlisted", "Rejected", "Won", "Withdrawn",
] as const;

export const ADVISOR_MODES = [
  { id: "find", label: "Find opportunities", hint: "Tell me about yourself and I'll find what fits." },
  { id: "idea", label: "Business idea", hint: "Describe an idea; I'll map it to opportunity categories." },
  { id: "project", label: "Project matching", hint: "Pick a project and find competitions for it." },
  { id: "competition", label: "Competition analysis", hint: "Understand one opportunity in depth." },
  { id: "winners", label: "Previous winners", hint: "Compare your project with documented winners." },
  { id: "prepare", label: "Application prep", hint: "Organise requirements, documents and deadlines." },
] as const;

export type AdvisorMode = (typeof ADVISOR_MODES)[number]["id"];

export const LIST_COLUMNS =
  "id,title,slug,short_description,type,scope,country,continent,location,format,organizer,deadline," +
  "application_fee,currency,prize,funding,eligibility,competitiveness_level,status,is_demo,first_discovered_at";

export const PAGE_SIZE = 20;
