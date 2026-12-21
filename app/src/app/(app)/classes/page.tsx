import ResourceList from "@/shared/ResourceList";
import { classes } from "./definition";

export default function Page(props: { searchParams: Promise<Record<string, string | undefined>> }) {
  return <ResourceList res={classes} {...props} />;
}
