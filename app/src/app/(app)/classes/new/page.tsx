import ResourceNew from "@/shared/ResourceNew";
import { classes } from "../definition";

export default function Page(props: { searchParams: Promise<{ error?: string }> }) {
  return <ResourceNew res={classes} {...props} />;
}
