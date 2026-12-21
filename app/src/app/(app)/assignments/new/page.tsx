import ResourceNew from "@/shared/ResourceNew";
import { assignments } from "../definition";

export default function Page(props: { searchParams: Promise<{ error?: string }> }) {
  return <ResourceNew res={assignments} {...props} />;
}
