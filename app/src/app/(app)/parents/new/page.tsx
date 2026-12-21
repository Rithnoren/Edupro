import ResourceNew from "@/shared/ResourceNew";
import { parents } from "../definition";

export default function Page(props: { searchParams: Promise<{ error?: string }> }) {
  return <ResourceNew res={parents} {...props} />;
}
