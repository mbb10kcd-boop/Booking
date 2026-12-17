import { db, schema } from "@/db";
import { PageHeader } from "@/components/PageHeader";
import { HoursReportClient } from "@/components/HoursReportClient";

export const dynamic = "force-dynamic";

export default async function TimerPage() {
  const orgs = await db.select().from(schema.organizations);
  const facilities = await db.select().from(schema.facilities);
  return (
    <div>
      <PageHeader title="Timeopgørelse" subtitle="Samlet timetal for bookinger i en periode - til fakturering af foreninger og lejere" />
      <HoursReportClient
        organizations={orgs
          .map((o) => ({ id: o.id, name: o.name, archived: !!o.archived }))
          .sort((a, b) => Number(a.archived) - Number(b.archived) || a.name.localeCompare(b.name, "da"))}
        facilities={facilities
          .filter((f) => !f.archived)
          .map((f) => ({ id: f.id, name: f.name, parentId: f.parentId, sortOrder: f.sortOrder ?? 0 }))
          .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, "da"))}
      />
    </div>
  );
}
