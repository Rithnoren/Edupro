import ResourceList from "@/shared/ResourceList";
import { users } from "./definition";

export default function Page(props: { searchParams: Promise<Record<string, string | undefined>> }) {
  return <ResourceList res={users} {...props} />;
}
