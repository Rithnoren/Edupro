import ResourceList from "@/shared/ResourceList";
import { results } from "./definition";

export default function Page(props: { searchParams: Promise<Record<string, string | undefined>> }) {
  return <ResourceList res={results} {...props} />;
}
