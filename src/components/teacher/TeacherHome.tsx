"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ChevronRight, Users } from "lucide-react";
import { Button, Chip, Card, EmptyState, SectionTitle } from "@/components/ui";
import { fetchClasses, patchClass, type TeacherClass } from "./api";
import { CreateClass } from "./CreateClass";
import { CoverStack, Loading, Problem } from "./shared";

export function TeacherHome({ name }: { name: string }) {
  const [classes, setClasses] = useState<TeacherClass[] | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    fetchClasses().then(setClasses).catch(setError);
  }, []);

  const reopen = (c: TeacherClass) =>
    patchClass(c.id, { archived: false, endsOn: null })
      .then((u) =>
        setClasses(
          (list) =>
            list?.map((x) =>
              x.id === u.id ? { ...x, archived: false, endsOn: null } : x,
            ) ?? null,
        ),
      )
      .catch(setError);

  const active = classes?.filter((c) => !c.archived) ?? [];
  const archived = classes?.filter((c) => c.archived) ?? [];

  return (
    <div className="flex flex-col gap-10">
      <div>
        <h1 className="font-display text-[1.75rem] font-semibold leading-tight text-ink sm:text-[2.25rem]">
          Namaste{name ? `, ${name}` : ""}
        </h1>
        <p className="mt-1 text-base text-muted">
          Make a class, share its code, set homework and see how every student
          is doing.
        </p>
      </div>

      <section aria-labelledby="my-classes" className="flex flex-col gap-4">
        <SectionTitle id="my-classes" title="My classes" />
        {error ? <Problem error={error} back={false} /> : null}
        {!classes && !error && <Loading label="Loading your classes…" />}
        {classes && active.length === 0 && (
          <EmptyState
            icon={<Users size={26} aria-hidden="true" />}
            title="No classes yet"
            message="Make your first class below. You will get a code to share with your students."
          />
        )}
        {active.length > 0 && <ClassGrid list={active} />}
      </section>

      {!error && (
        <CreateClass
          onCreated={(c) => setClasses((list) => [c, ...(list ?? [])])}
        />
      )}

      {archived.length > 0 && (
        <section aria-labelledby="archived" className="flex flex-col gap-4">
          <SectionTitle
            id="archived"
            as="h3"
            title="Ended classes"
            hint="Students cannot join these. Reopen one any time."
          />
          <ClassGrid list={archived} onReopen={reopen} />
        </section>
      )}
    </div>
  );
}

function ClassGrid({
  list,
  onReopen,
}: {
  list: TeacherClass[];
  onReopen?: (c: TeacherClass) => void;
}) {
  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {list.map((c) => (
        <li key={c.id}>
          <Link
            href={`/teacher/classes/${c.id}`}
            className="block h-full rounded-card focus-visible:outline-offset-4"
          >
            <Card interactive className="flex h-full items-center gap-4">
              <div className="min-w-0 flex-1">
                <CoverStack bookIds={c.bookIds} size={40} />
                <p className="mt-3 truncate font-display text-xl font-semibold text-ink">
                  {c.name}
                </p>
                <p className="mt-0.5 text-sm text-muted">
                  Class {c.grade}
                  {c.subject ? ` · ${c.subject}` : ""} · {c.students}{" "}
                  {c.students === 1 ? "student" : "students"}
                </p>
                <Chip
                  tone={c.archived ? "neutral" : "accent"}
                  className="mt-3 font-mono tracking-[0.12em]"
                >
                  {c.code}
                </Chip>
              </div>
              <ChevronRight
                size={20}
                aria-hidden="true"
                className="shrink-0 text-muted"
              />
            </Card>
          </Link>
          {onReopen && (
            <Button
              variant="secondary"
              className="mt-2"
              onClick={() => onReopen(c)}
            >
              Reopen
            </Button>
          )}
        </li>
      ))}
    </ul>
  );
}
