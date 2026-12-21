import ResourceList from "@/shared/ResourceList";
import { teachers } from "./definition";

export default function Page(props: { searchParams: Promise<Record<string, string | undefined>> }) {
  return <ResourceList res={teachers} {...props} />;
}
