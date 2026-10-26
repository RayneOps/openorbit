import { redirect } from "next/navigation";

// Legacy route — redirect to the new Command Center
export default function OverviewRedirect() {
  redirect("/command-center");
}
