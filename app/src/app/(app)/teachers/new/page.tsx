import ResourceNew from "@/shared/ResourceNew";
import { teachers } from "../definition";

export default function Page(props: { searchParams: Promise<{ error?: string }> }) {
  return <ResourceNew res={teachers} {...props} />;
}
