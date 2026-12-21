import ResourceNew from "@/shared/ResourceNew";
import { results } from "../definition";

export default function Page(props: { searchParams: Promise<{ error?: string }> }) {
  return <ResourceNew res={results} {...props} />;
}
