import { CreateTable } from "./pages/CreateTable";
import { Landing } from "./pages/Landing";
import { Join } from "./pages/Join";
import { matchRoute, usePath } from "./lib/router";
import { LinkInvalid } from "./pages/LinkInvalid";
import { seatToken } from "./lib/session";
import { TableScreen } from "./table/TableScreen";

export function App() {
  const route = matchRoute(usePath());
  switch (route.name) {
    case "home":
      return <Landing />;
    case "new":
      return <CreateTable />;
    case "join":
      return <Join token={route.token} />;
    case "table": {
      const token = seatToken(route.tableId);
      // E5: a table link this browser is not seated at.
      if (!token) return <LinkInvalid />;
      return <TableScreen key={route.tableId} tableId={route.tableId} guestToken={token} />;
    }
    default:
      return <LinkInvalid />;
  }
}
