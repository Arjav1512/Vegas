// P5 · Privacy notice and Terms (owner, 2026-12-12: both ship with open sign-up). /privacy and /terms.
// SPEC-GAP: the design system has no text page. This uses the entry header, the page title and body type tokens, and a
// single reading column; review pack decision.
// The contact address is the Vegas Gmail account, public, from VITE_CONTACT_EMAIL.
import type { ReactNode } from "react";
import { EntryHeader } from "./EntryHeader";
import "./entry.css";

const CONTACT = (import.meta.env.VITE_CONTACT_EMAIL as string | undefined)?.trim() ?? "";
/** The date both pages were last changed. */
export const LEGAL_UPDATED = "15 December 2026";

function Page({ title, children, contact }: { title: string; children: ReactNode; contact: string }) {
  return (
    <div className="t-entry">
      <EntryHeader create />
      <main className="t-legal">
        <h1 className="t-legal__title">{title}</h1>
        <p className="t-legal__meta">Last updated {LEGAL_UPDATED}. Questions: {contact ? <span className="t-legal__mail">{contact}</span> : "the Vegas email address"}.</p>
        {children}
      </main>
    </div>
  );
}

export function Privacy({ contact = CONTACT }: { contact?: string }) {
  return (
    <Page title="Privacy notice" contact={contact}>
      <p>
        Vegas is a free, play-money poker site for private home games, run by Arjav Jain. This page says what Vegas keeps
        about you, who handles it, and how to have it deleted.
      </p>
      <h2>What Vegas keeps</h2>
      <ul>
        <li>
          <b>Your account:</b> your email address and your password. Supabase stores the password in a form nobody can
          read back, Vegas included. Accounts have no name or photo.
        </li>
        <li>
          <b>Nicknames:</b> the nickname you choose at each table, as a guest or with an account.
        </li>
        <li>
          <b>Game history:</b> seats, chips, actions, chat messages and the hands played at each table. Your own cards are
          stored encrypted and shown only to you during the hand. After the session, players dealt into the same hand can
          verify its shuffle, which shows every card dealt in it, including yours. A table's history can't be edited afterwards, so
          nicknames stay in session results and hand history.
        </li>
        <li>
          <b>Ledger:</b> with an account, your results from each session, who owes whom chips, and the payments recorded
          against them.
        </li>
        <li>
          <b>In your browser:</b> your sign-in session and, as a guest, the token that keeps your seat. No advertising, no
          analytics and no tracking cookies.
        </li>
        <li>
          <b>Your IP address and browser details:</b> Supabase keeps them with your sign-in sessions and in its security
          log; the game server uses your IP address for abuse limits while you're connected; Cloudflare sees them during
          the bot check; the hosting providers' logs may keep them for a short time.
        </li>
      </ul>
      <h2>Where it's stored</h2>
      <ul>
        <li>
          <b>Supabase, in Singapore:</b> the database (accounts, game history and the ledger) and sign-in.
        </li>
        <li>
          <b>Render, in Singapore:</b> the game server, which holds open tables in memory while they're played.
        </li>
      </ul>
      <p>
        Encrypted backups of the database are kept for up to 90 days (on GitHub). After you ask for deletion, your data
        leaves the backups as they expire, within 90 days.
      </p>
      <h2>Who handles it</h2>
      <ul>
        <li>
          <b>Supabase:</b> the database and sign-in.
        </li>
        <li>
          <b>Render:</b> the game server.
        </li>
        <li>
          <b>Vercel:</b> serves the website. It keeps no account or game data.
        </li>
        <li>
          <b>Google (Gmail):</b> sends the sign-up and password-reset codes to your email address.
        </li>
        <li>
          <b>Cloudflare Turnstile:</b> checks that a person, not a script, is signing up, signing in or resetting a
          password.
        </li>
        <li>
          <b>GitHub:</b> stores encrypted backups.
        </li>
      </ul>
      <p>Vegas sells nothing and shares nothing with anyone else.</p>
      <h2>How long</h2>
      <ul>
        <li>Your account stays until you ask for it to be deleted.</li>
        <li>A sign-up that never entered its code is deleted within about a month.</li>
        <li>Session results and hand history stay, because the other players' records depend on them.</li>
      </ul>
      <h2>Deleting your account</h2>
      <p>
        Email {contact ? <span className="t-legal__mail">{contact}</span> : "the Vegas email address"} from the address you
        signed up with. Your email address, password and the link between your account and your seats are deleted. The
        nicknames you used stay in past session results, no longer tied to you.
      </p>
      <p>You can also ask for a copy of what Vegas keeps about you, or for a correction, at the same address.</p>
      <h2>Age</h2>
      <p>Vegas is for people aged 18 or over.</p>
      <h2>Changes</h2>
      <p>If this notice changes, the date at the top changes with it.</p>
    </Page>
  );
}

export function Terms({ contact = CONTACT }: { contact?: string }) {
  return (
    <Page title="Terms" contact={contact}>
      <p>By using Vegas you accept these terms. They're short on purpose.</p>
      <h2>Play money only</h2>
      <ul>
        <li>Chips in Vegas are play money. They have no value.</li>
        <li>Chips can't be bought, sold or exchanged for money, goods, services, cryptocurrency or anything else of value.</li>
        <li>There are no prizes. Leaderboards, jackpots and bounties are only for fun.</li>
        <li>
          Vegas isn't for real-money games: don't use it to run, record or settle bets or debts in real money. Settle-up
          records play-money chips only.
        </li>
      </ul>
      <h2>Who can play</h2>
      <p>You must be 18 or over.</p>
      <h2>Playing fair</h2>
      <ul>
        <li>No cheating, sharing cards, colluding, bots or software that helps you play.</li>
        <li>One account per person.</li>
        <li>Be decent in chat.</li>
      </ul>
      <p>The host runs their table and can remove players. The person who runs Vegas can stop an account hosting, or close it.</p>
      <h2>No guarantees</h2>
      <p>
        Vegas is free and provided as it is. It may change, pause or stop, and a table or its history may be lost. Vegas
        isn't liable for any loss from using it, to the extent the law allows.
      </p>
      <h2>Law and changes</h2>
      <p>These terms are governed by the laws of India. If they change, the date at the top changes with them.</p>
      <h2>Contact</h2>
      <p>{contact ? <span className="t-legal__mail">{contact}</span> : "The Vegas email address"}.</p>
    </Page>
  );
}
