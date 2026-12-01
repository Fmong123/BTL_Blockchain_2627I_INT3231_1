import { notFound } from "next/navigation";
import { z } from "zod";
import { WorkGroupScreen } from "~~/components/works/WorkGroups";

export default async function WorkGroupPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  return <WorkGroupScreen id={id} />;
}
