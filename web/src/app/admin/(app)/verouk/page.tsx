import Link from "next/link";
import { Icon } from "@/components/admin/Icon";
import { CancelPanel, GroupPanel, RestoreButton } from "@/components/admin/verouk/LessonControls";
import { btnClass, PageHead, Pill } from "@/components/admin/ui";
import { requirePageArea } from "@/lib/admin/next";
import { pl } from "@/lib/assistant/greeting";
import { weekStart } from "@/lib/clock";
import { addDays, formatDayHeading, formatTime, formatWeekSpan } from "@/lib/dates";
import { getLessons, type Lesson } from "@/lib/verouk/queries";
import { countEnrolments } from "@/lib/verouk/enrolment";
import { VeroukTabs } from "@/components/admin/requests/Tabs";

const KIDS: [string, string, string, string] = ["otrok", "otroka", "otroci", "otrok"];
/** "torek, 27. oktober" (the prototype's fDay). */
const fDay = (iso: string) => {
  const d = formatDayHeading(iso);
  return d.charAt(0).toLowerCase() + d.slice(1);
};
const firstOf = (name: string) => {
  const w = name.trim().split(/\s+/);
  return w.length > 1 ? w[w.length - 2] : w[0];
};

function LessonCard({ l, me }: { l: Lesson; me: string }) {
  const p = l.pending;
  return (
    <div className={`group${l.cancelled ? " off" : ""}`}>
      <div>
        <h3>{l.name}</h3>
        <p>
          {fDay(l.date)}, {formatTime(l.time)} · {l.place}
        </p>
        <p className="wsum">
          {pl(l.kids, KIDS)}
          {l.cancelled ? (
            <>
              {" · "}
              <Pill tone="alert">Odpade</Pill>
            </>
          ) : null}
          {p ? (
            <>
              {" · "}
              <Pill tone="gold">
                {p.action === "lesson.cancel" ? "odpoved" : "vrnitev"} {p.by === me ? "čaka župnika" : `čaka potrditev · ${firstOf(p.byName)}`}
              </Pill>
            </>
          ) : null}
        </p>
      </div>
      {p ? null : l.cancelled ? (
        <RestoreButton groupId={l.groupId} date={l.date} />
      ) : (
        <Link href={`/verouk?odpade=${l.groupId}`} className={btnClass()} scroll={false} prefetch={false}>
          <Icon name="ban" />
          Ta teden odpade
        </Link>
      )}
      {p ? null : (
        <Link href={`/verouk?uredi=${l.groupId}`} className={btnClass({ variant: "ghost" })} scroll={false} prefetch={false}>
          <Icon name="pen" />
          Uredi
        </Link>
      )}
      {l.message ? <p className="msg">»{l.message}«</p> : null}
    </div>
  );
}

export default async function VeroukPage({ searchParams }: { searchParams: Promise<{ odpade?: string | string[]; uredi?: string | string[] }> }) {
  const actor = await requirePageArea("verouk");
  const { odpade, uredi } = await searchParams;
  const from = weekStart();
  const [lessons, enrolments] = await Promise.all([getLessons(from), countEnrolments()]);
  const gid = Number(Array.isArray(odpade) ? odpade[0] : odpade);
  const open = lessons.find((l) => l.groupId === gid && !l.cancelled && !l.pending);
  const eid = Number(Array.isArray(uredi) ? uredi[0] : uredi);
  const edit = lessons.find((l) => l.groupId === eid && !l.pending);

  return (
    <div className="page enter">
      <PageHead title="Verouk" sub={`Teden ${formatWeekSpan(from, addDays(from, 6))}. Če ura odpade, starši to vidijo na strani.`} />
      <VeroukTabs current="/verouk" enrolments={enrolments} />
      {lessons.length ? (
        <div className="groups">
          {lessons.map((l) => (
            <LessonCard key={l.groupId} l={l} me={actor.id} />
          ))}
        </div>
      ) : (
        <div className="calm">
          <h3>Ni skupin verouka.</h3>
          <p>Ko bodo skupine vpisane, bodo tukaj ure za ta teden.</p>
        </div>
      )}
      {edit ? <GroupPanel key={`e${edit.groupId}`} groupId={edit.groupId} name={edit.name} place={edit.place} time={edit.time} /> : null}
      {open ? <CancelPanel key={open.groupId} groupId={open.groupId} date={open.date} name={open.name} when={`${fDay(open.date)}, ${formatTime(open.time)}`} /> : null}
    </div>
  );
}
