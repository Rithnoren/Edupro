import ResourceNew from "@/shared/ResourceNew";
import { students } from "../definition";

export default function Page(props: { searchParams: Promise<{ error?: string }> }) {
  return <ResourceNew res={students} {...props} />;
}
