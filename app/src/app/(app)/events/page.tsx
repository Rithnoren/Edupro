import ResourceList from "@/shared/ResourceList";
import { events } from "./definition";

export default function Page(props: { searchParams: Promise<Record<string, string | undefined>> }) {
  return <ResourceList res={events} {...props} />;
}
