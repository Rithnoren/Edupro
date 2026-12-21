import ResourceList from "@/shared/ResourceList";
import { students } from "./definition";

export default function Page(props: { searchParams: Promise<Record<string, string | undefined>> }) {
  return <ResourceList res={students} {...props} />;
}
