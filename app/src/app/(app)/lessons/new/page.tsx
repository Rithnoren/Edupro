import ResourceNew from "@/shared/ResourceNew";
import { lessons } from "../definition";

export default function Page(props: { searchParams: Promise<{ error?: string }> }) {
  return <ResourceNew res={lessons} {...props} />;
}
