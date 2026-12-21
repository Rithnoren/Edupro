import ResourceList from "@/shared/ResourceList";
import { parents } from "./definition";

export default function Page(props: { searchParams: Promise<Record<string, string | undefined>> }) {
  return <ResourceList res={parents} {...props} />;
}
