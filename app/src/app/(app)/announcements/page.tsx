import ResourceList from "@/shared/ResourceList";
import { announcements } from "./definition";

export default function Page(props: { searchParams: Promise<Record<string, string | undefined>> }) {
  return <ResourceList res={announcements} {...props} />;
}
