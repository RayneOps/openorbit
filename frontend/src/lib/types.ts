export type Role = "admin" | "member";

export type OpportunityStatus =
  | "discovered" | "processing" | "verified" | "published" | "expired" | "rejected" | "needs_review";

export type CompetitivenessLevel = "Low" | "Moderate" | "High" | "Very High" | "Unknown";

export interface Opportunity {
  id: string;
  title: string;
  slug: string;
  description: string | null;
  short_description: string | null;
  type: string;
  subtype: string | null;
  scope: "Country" | "Continental" | "International" | null;
  country: string | null;
  continent: string | null;
  location: string | null;
  format: "Online" | "In-person" | "Hybrid" | null;
  organizer: string | null;
  organizer_url: string | null;
  official_url: string | null;
  application_url: string | null;
  deadline: string | null;
  deadline_text: string | null;
  start_date: string | null;
  end_date: string | null;
  application_fee: number | null;
  currency: string | null;
  prize: string | null;
  prize_amount_usd: number | null;
  funding: string | null;
  eligibility: string[];
  age_requirement: string | null;
  education_requirement: string | null;
  academic_levels: string[];
  nationality_requirement: string | null;
  eligible_countries: string[];
  eligible_continents: string[];
  experience_requirement: string | null;
  team_requirement: string | null;
  project_stage: string[];
  skills: string[];
  technologies: string[];
  industry: string[];
  themes: string[];
  benefits: string[];
  requirements: string[];
  application_process: string | null;
  selection_stages: string[];
  judging_criteria: string[];
  previous_winner_information: string | null;
  competition_edition: string | null;
  edition_number: number | null;
  first_edition_year: number | null;
  published_applicant_count: number | null;
  published_finalist_count: number | null;
  published_winner_count: number | null;
  competitiveness_score: number | null;
  competitiveness_level: CompetitivenessLevel;
  competitiveness_reasons: string[];
  competitiveness_confidence: number | null;
  source_url: string | null;
  source_name: string | null;
  first_discovered_at: string;
  last_verified_at: string | null;
  last_updated_at: string;
  status: OpportunityStatus;
  verification_status: string;
  verification_notes: string[];
  ai_confidence: number | null;
  merged_into: string | null;
  is_demo: boolean;
}

export type OpportunityListItem = Pick<
  Opportunity,
  | "id" | "title" | "slug" | "short_description" | "type" | "scope" | "country" | "continent" | "location"
  | "format" | "organizer" | "deadline" | "application_fee" | "currency" | "prize" | "funding" | "eligibility"
  | "competitiveness_level" | "status" | "is_demo" | "first_discovered_at"
>;

export interface MatchResult {
  match_score: number;
  eligibility: "eligible" | "likely_eligible" | "unknown" | "not_eligible";
  reasons: string[];
  missing_information: string[];
  warnings: string[];
}

export interface PreviousWinner {
  id: string;
  year: number | null;
  edition: string | null;
  winner_name: string | null;
  winner_country: string | null;
  organization: string | null;
  project_name: string | null;
  project_description: string | null;
  industry: string[];
  technologies: string[];
  project_stage: string | null;
  prize: string | null;
  winner_url: string | null;
  source_url: string | null;
  verified: boolean;
}

export interface ExperienceItem {
  title: string;
  organization?: string;
  period?: string;
  description?: string;
}

export interface Profile {
  id: string;
  role: Role;
  email: string | null;
  full_name: string | null;
  date_of_birth: string | null;
  nationality: string | null;
  country: string | null;
  region: string | null;
  city: string | null;
  institution: string | null;
  field_of_study: string | null;
  academic_level: string | null;
  cgpa: number | null;
  cgpa_scale: number | null;
  graduation_year: number | null;
  skills: string[];
  programming_languages: string[];
  certifications: ExperienceItem[];
  work_experience: ExperienceItem[];
  volunteer_experience: ExperienceItem[];
  awards: ExperienceItem[];
  leadership_experience: ExperienceItem[];
  github_url: string | null;
  linkedin_url: string | null;
  portfolio_url: string | null;
  twitter_url: string | null;
  other_links: { label: string; url: string }[];
  interests: string | null;
}

export interface Project {
  id: string;
  user_id: string;
  name: string;
  description: string | null;
  problem: string | null;
  solution: string | null;
  target_users: string | null;
  industry: string[];
  stage: string | null;
  technologies: string[];
  stack: string | null;
  team_size: number | null;
  location: string | null;
  country: string | null;
  users: number | null;
  revenue: string | null;
  funding: string | null;
  project_url: string | null;
  github_url: string | null;
  demo_url: string | null;
  created_at: string;
  updated_at: string;
}

export type ApplicationStatus =
  | "Interested" | "Planning" | "Preparing" | "Applied" | "Shortlisted" | "Rejected" | "Won" | "Withdrawn";

export interface Application {
  id: string;
  opportunity_id: string;
  project_id: string | null;
  status: ApplicationStatus;
  notes: string | null;
  applied_at: string | null;
  updated_at: string;
  opportunity?: OpportunityListItem;
}

export interface SearchFilters {
  keywords: string[];
  types: string[];
  scope: string | null;
  countries: string[];
  continents: string[];
  format: string | null;
  free_only: boolean;
  has_prize: boolean;
  has_funding: boolean;
  deadline_within_days: number | null;
  open_only: boolean;
  industries: string[];
  technologies: string[];
  audience: string | null;
}

export interface AdvisorCard {
  id: string;
  slug: string;
  title: string;
  type: string;
  scope: string | null;
  deadline: string | null;
  prize: string | null;
  organizer: string | null;
  application_fee: number | null;
  competitiveness_level: CompetitivenessLevel;
  is_demo: boolean;
  match: MatchResult;
}

export interface AdvisorAnalysis {
  kind: "competition" | "winners" | "checklist";
  summary?: string;
  eligibility_assessment?: string | null;
  key_requirements?: string[];
  competition_structure?: string | null;
  judging_criteria?: string[];
  documented_similarities?: { point: string; evidence: string | null }[];
  ai_interpretation?: string[];
  missing_requirements?: string[];
  missing_information?: string[];
  caveats?: string[];
  documents?: string[];
  steps?: string[];
  key_dates?: string[];
  project_description_tips?: string[];
  open_questions?: string[];
  winners_count?: number;
}

export interface AdvisorMessage {
  id?: string;
  role: "user" | "assistant";
  content: string;
  metadata?: { results?: AdvisorCard[]; analysis?: AdvisorAnalysis | null };
}
