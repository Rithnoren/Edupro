import ResourceNew from "@/shared/ResourceNew";
import { subjects } from "../definition";

export default function Page(props: { searchParams: Promise<{ error?: string }> }) {
  return <ResourceNew res={subjects} {...props} />;
}
