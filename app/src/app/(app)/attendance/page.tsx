import ResourceList from "@/shared/ResourceList";
import { attendance } from "./definition";

export default function Page(props: { searchParams: Promise<Record<string, string | undefined>> }) {
  return <ResourceList res={attendance} {...props} />;
}
