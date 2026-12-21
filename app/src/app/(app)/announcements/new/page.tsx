import ResourceNew from "@/shared/ResourceNew";
import { announcements } from "../definition";

export default function Page(props: { searchParams: Promise<{ error?: string }> }) {
  return <ResourceNew res={announcements} {...props} />;
}
