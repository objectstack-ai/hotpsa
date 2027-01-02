import type { Metadata } from 'next';
import Link from 'next/link';
import { HomeLayout } from 'fumadocs-ui/layouts/home';
import { roadmap } from '@/.collected/home.json';
import { Week } from '@/components/week';
import { sizeOf } from '@/lib/image';
import { baseOptions } from '@/lib/layout';
import { site } from '@/lib/site';

export const metadata: Metadata = { alternates: { canonical: '/' } };

const more = 'font-medium text-brand underline-offset-4 hover:underline';
const quiet = 'text-fd-muted-foreground';

const Screen = ({ name, alt, first }: { name: string; alt: string; first?: boolean }) => (
  <img className="screen" src={`/images/${name}`} alt={alt} {...sizeOf(name)} loading={first ? undefined : 'lazy'} />
);

function Section({ title, children, id }: { title: string; children: React.ReactNode; id?: string }) {
  return (
    <section id={id} className="scroll-mt-20 border-t py-16 md:py-24">
      <h2 className="display mb-8 max-w-3xl text-3xl md:text-[2.6rem]">{title}</h2>
      {children}
    </section>
  );
}

// Everything said here was seen in the running app. What it does not do yet stands under the buttons and in the roadmap.
const today = [
  ['Projects', 'Presales, delivery and internal work, with the contract value, a billing cap, and what was agreed at the start.'],
  ['Jobs and rate cards', 'What you sell on a project, each job at its own price and with its own budget of hours.'],
  ['Time', 'Book by project, job and day. The project manager approves the week.'],
  ['Expenses', 'What people paid for a project, approved the same way. They are not in the margin yet.'],
  ['Reminders', 'On Monday, whoever has not submitted last week gets one message.'],
  ['Closed time', 'Once a month is reported, close it. Nobody adds or changes its hours and expenses any more. What waits can still be approved.'],
];

export default function Page() {
  return (
    <HomeLayout
      {...baseOptions}
      links={[
        { text: 'Documentation', url: '/docs' },
        { text: 'Roadmap', url: '/#roadmap' },
      ]}
    >
      <main className="mx-auto w-full max-w-6xl px-5 text-[17px] leading-relaxed">
        <header className="pt-14 pb-12 md:pt-20">
          <h1 className="display max-w-4xl text-[2.7rem] md:text-7xl">The open-source PSA that shows what every project earns.</h1>
          <p className={`mt-7 max-w-2xl text-lg md:text-xl ${quiet}`}>
            For IT services and consulting firms. HotPSA builds the cost of each client project from approved hours. Run it on your own servers,
            and change it to fit how you work.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/docs/try" className="rounded-md bg-[#0f766e] px-5 py-3 font-semibold text-white hover:bg-[#0b5f59]">
              Try it on your computer
            </Link>
            <Link href="/docs" className="rounded-md border px-5 py-3 font-semibold hover:bg-fd-accent">
              Read the documentation
            </Link>
          </div>
          <p className={`mt-6 max-w-2xl ${quiet}`}>
            <strong className="text-fd-foreground">This is a preview version.</strong> It has no billing, accounting sync, resource scheduling or spreadsheet import
            of running projects yet. The margin is the contract value less the cost so far, so it reads too high until a project ends.{' '}
            <a className={more} href="#roadmap">
              What comes when
            </a>
          </p>
        </header>
        <figure className="pb-16 md:pb-24">
          <div className="max-md:hidden">
            <Screen first name="project-margins.png" alt="The list Project Margins of a demo company: eight projects with their manager, labor cost, gross margin and margin in percent. Clinic Operations Rollout is at minus 8 percent." />
          </div>
          {/* A page this wide cannot be read on a phone. A phone shows the phone. */}
          <div className="mx-auto max-w-[320px] md:hidden">
            <Screen first name="phone-margins.png" alt="The same list on a phone." />
          </div>
          <figcaption className={`mt-4 max-w-3xl text-base ${quiet}`}>
            A demo company. Three of its eight projects cost more than they bring in, two of them on purpose: a proposal and internal work.
          </figcaption>
        </figure>

        <Section title="Hours count once somebody has approved them">
          <div className="grid items-start gap-10 md:grid-cols-2 md:gap-14">
            <div>
              <p className={quiet}>
                Anna booked 23 hours on a fixed-fee project in one week. Until her project manager approves them, they are not in its cost.
                Approve them here and watch the margin.
              </p>
              <p className={`mt-4 ${quiet}`}>
                Nobody approves their own hours. Behind each total you find the person, the day and who approved it.
              </p>
              <p className="mt-4">
                <Link className={more} href="/docs/manual/numbers">
                  How cost and margin are worked out
                </Link>
              </p>
            </div>
            <Week />
          </div>
          <div className="mt-12 max-md:hidden">
            <Screen name="timesheet.png" alt="Anna's timesheet as her project manager sees it: five days, 23 hours, with the buttons Approve and Reject." />
          </div>
        </Section>

        <Section title="Cost stays with the people you choose">
          <p className={`mb-10 max-w-2xl ${quiet}`}>
            Team members see no prices, no cost and no margin. A project manager sees cost and margin only after your accountant ticks{' '}
            <em className="not-italic text-fd-foreground">Sees Cost</em> for them, and only on the projects they manage.
          </p>
          <div className="grid gap-10 md:grid-cols-2">
            <figure>
              <Screen name="jobs-accountant.png" alt="The list of jobs as the project accountant sees it, with a column Bill Rate." />
              <figcaption className={`mt-3 text-base ${quiet}`}>The jobs, as the accountant sees them</figcaption>
            </figure>
            <figure>
              <Screen name="jobs-member.png" alt="The same list as a team member sees it: fewer projects, and no column Bill Rate." />
              <figcaption className={`mt-3 text-base ${quiet}`}>The same page for Anna: her projects, without the rates</figcaption>
            </figure>
          </div>
          <div className="mt-10 rounded-xl bg-tint p-5 md:p-7">
            <p className="max-w-3xl">
              The same holds for AI. An assistant that Anna connects signs in as Anna. Asked for the cost of her project, it is told:{' '}
              <strong>“You do not have permission to perform this action.”</strong>{' '}
              <Link className={more} href="/docs/make/assistant">
                Connect an assistant
              </Link>
            </p>
          </div>
        </Section>

        <Section title="Change it, and still upgrade">
          <div className="grid items-start gap-10 md:grid-cols-[2fr_3fr] md:gap-14">
            <div>
              <p className={quiet}>
                Your customers want a purchase order number on everything? Add the field yourself, on a page, without touching the source code.
                Your changes are kept apart from ours.
              </p>
              <p className={`mt-4 ${quiet}`}>
                We tried it: a field added to an installed HotPSA, filled in, and the app moved to a newer build. The field and its value were still there.
              </p>
              <p className="mt-4">
                <Link className={more} href="/docs/make/first-change">
                  Your first change
                </Link>
              </p>
            </div>
            <Screen name="own-field.png" alt="A customer after the upgrade. Under Other stands the added field, Purchase Order Number, with the value PO-4471." />
          </div>
        </Section>

        <Section title="What it does today">
          <dl className="grid gap-x-12 md:grid-cols-2">
            {today.map(([name, what]) => (
              <div key={name} className="border-t py-5">
                <dt className="font-semibold">{name}</dt>
                <dd className={`mt-1 ${quiet}`}>{what}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-6">
            It works on its own, with no CRM needed.{' '}
            <Link className={more} href="/docs/what">
              The whole list
            </Link>
          </p>
        </Section>

        <Section id="roadmap" title="What comes when">
          <p className={`-mt-3 mb-8 max-w-2xl ${quiet}`}>The versions come in this order. There are no dates.</p>
          <ul>
            {roadmap.map(({ version, name, state, what }) => (
              <li key={name} className="grid gap-x-8 gap-y-1 border-t py-5 md:grid-cols-[16rem_1fr]">
                <div>
                  <p className="font-semibold">
                    {version} {name}
                  </p>
                  {state && <p className="text-base text-brand">{state}</p>}
                </div>
                <p className={quiet}>{what}</p>
              </li>
            ))}
          </ul>
          <p className={`mt-6 max-w-3xl ${quiet}`}>
            General ledger, tax invoices, payroll and IT support tickets are left out on purpose.{' '}
            <a className={more} href={`${site.github}/blob/main/docs/ROADMAP.md`}>
              The full roadmap
            </a>
          </p>
        </Section>

        <Section title="Yours to run">
          <div className="grid gap-10 md:grid-cols-2">
            <div>
              <h3 className="font-semibold">On your own server</h3>
              <p className={`mt-2 mb-3 ${quiet}`}>HotPSA runs in Docker and keeps its data in your own PostgreSQL. There is no fee for each user.</p>
              <Link href="/docs/install" className={more}>
                Install it
              </Link>
            </div>
            <div>
              <h3 className="font-semibold">With the source in the open</h3>
              <p className={`mt-2 mb-3 ${quiet}`}>
                Licensed under AGPL-3.0: use it and change all of it. Whoever offers a changed version over a network offers its source to the users too.
              </p>
              <a href={site.github} className={more}>
                Read the source
              </a>
            </div>
          </div>
        </Section>
      </main>
      <footer className="border-t">
        <div className={`mx-auto flex w-full max-w-6xl flex-wrap gap-x-6 gap-y-2 px-5 py-8 text-sm ${quiet}`}>
          <span>HotPSA, AGPL-3.0</span>
          <Link href="/docs">Documentation</Link>
          <a href={site.github}>GitHub</a>
          <a href={`${site.github}/issues`}>Questions and faults</a>
          <a href="https://objectstack.ai" className="md:ml-auto">
            Built on ObjectStack
          </a>
        </div>
      </footer>
    </HomeLayout>
  );
}
