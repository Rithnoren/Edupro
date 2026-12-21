import ResourceNew from "@/shared/ResourceNew";
import { attendance } from "../definition";

export default function Page(props: { searchParams: Promise<{ error?: string }> }) {
  return <ResourceNew res={attendance} {...props} />;
}
