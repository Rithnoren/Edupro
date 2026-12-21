import ResourceList from "@/shared/ResourceList";
import { exams } from "./definition";

export default function Page(props: { searchParams: Promise<Record<string, string | undefined>> }) {
  return <ResourceList res={exams} {...props} />;
}
