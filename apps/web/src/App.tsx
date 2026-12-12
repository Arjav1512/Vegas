import { useAccount } from "./account/auth";
import { SignInHost } from "./account/SignInHost";
import { CreateTable } from "./pages/CreateTable";
import { Privacy, Terms } from "./pages/Legal";
import { Landing } from "./pages/Landing";
import { Join } from "./pages/Join";
import { matchRoute, usePath } from "./lib/router";
import { LifetimeLedgerPage } from "./ledger/LifetimeLedger";
import { EntryLoading, LinkInvalid } from "./pages/LinkInvalid";
import { ServerGate } from "./pages/ServerGate";
import { seatToken } from "./lib/session";
import { TableScreen } from "./table/TableScreen";

export function App() {
  return (
    <>
      <Routes />
      <SignInHost />
    </>
  );
}

function Routes() {
  const route = matchRoute(usePath());
  const account = useAccount();
  switch (route.name) {
    case "home":
      return <Landing />;
    case "new":
      return (
        <ServerGate>
          <CreateTable />
        </ServerGate>
      );
    case "ledger":
      return (
        <ServerGate>
          <LifetimeLedgerPage />
        </ServerGate>
      );
    case "privacy":
      return <Privacy />;
    case "terms":
      return <Terms />;
    case "join":
      return (
        <ServerGate loading={<EntryLoading text="Opening the table…" />}>
          <Join token={route.token} />
        </ServerGate>
      );
    case "table": {
      const token = seatToken(route.tableId);
      // A signed-in account without a seat token in this tab (another device) opens its seat with its access token;
      // the server refuses if the account has no seat there. Otherwise E5: a table link this browser is not seated at.
      if (!token && !account.ready) return <EntryLoading text="Connecting to the table…" />;
      if (!token && !account.email) return <LinkInvalid />;
      return (
        <ServerGate loading={<EntryLoading text="Connecting to the table…" />}>
          <TableScreen key={route.tableId} tableId={route.tableId} guestToken={token} />
        </ServerGate>
      );
    }
    default:
      return <LinkInvalid />;
  }
}
