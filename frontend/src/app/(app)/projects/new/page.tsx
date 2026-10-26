import { ProjectForm } from "@/components/ProjectForm";
import { PageHeader } from "@/components/ui";

export default function NewProjectPage() {
  return (
    <>
      <PageHeader eyebrow="My Projects" title="New project" description="The more precise the industry, stack and stage, the better the matches." />
      <ProjectForm />
    </>
  );
}
