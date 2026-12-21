import ResourceNew from "@/shared/ResourceNew";
import { exams } from "../definition";

export default function Page(props: { searchParams: Promise<{ error?: string }> }) {
  return <ResourceNew res={exams} {...props} />;
}
