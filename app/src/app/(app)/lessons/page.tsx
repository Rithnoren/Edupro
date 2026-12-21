import ResourceList from "@/shared/ResourceList";
import { lessons } from "./definition";

export default function Page(props: { searchParams: Promise<Record<string, string | undefined>> }) {
  return <ResourceList res={lessons} {...props} />;
}
