import { CreateTable } from "./pages/CreateTable";
import { Landing } from "./pages/Landing";
import { Join } from "./pages/Join";
import { matchRoute, usePath } from "./lib/router";
import { EntryLoading, LinkInvalid } from "./pages/LinkInvalid";
import { ServerGate } from "./pages/ServerGate";
import { seatToken } from "./lib/session";
import { TableScreen } from "./table/TableScreen";

export function App() {
  const route = matchRoute(usePath());
  switch (route.name) {
    case "home":
      return <Landing />;
    case "new":
      return (
        <ServerGate>
          <CreateTable />
        </ServerGate>
      );
    case "join":
      return (
        <ServerGate loading={<EntryLoading text="Opening the table…" />}>
          <Join token={route.token} />
        </ServerGate>
      );
    case "table": {
      const token = seatToken(route.tableId);
      // E5: a table link this browser is not seated at.
      if (!token) return <LinkInvalid />;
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
