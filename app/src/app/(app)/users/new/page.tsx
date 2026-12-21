import ResourceNew from "@/shared/ResourceNew";
import { users } from "../definition";

export default function Page(props: { searchParams: Promise<{ error?: string }> }) {
  return <ResourceNew res={users} {...props} />;
}
