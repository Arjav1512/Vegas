import { CreateTable } from "./pages/CreateTable";
import { Landing } from "./pages/Landing";
import { Join } from "./pages/Join";
import { matchRoute, navigate, usePath } from "./lib/router";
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
      if (!token) {
        return (
          <main className="page">
            <div className="panel">
              <h1 className="brand">VEGAS</h1>
              <p>This tab isn't seated at this table. Open the invite link to join.</p>
            </div>
          </main>
        );
      }
      return <TableScreen key={route.tableId} tableId={route.tableId} guestToken={token} />;
    }
    default:
      return (
        <main className="page">
          <div className="panel">
            <h1 className="brand">VEGAS</h1>
            <p>Page not found.</p>
            <button className="btn btn-primary" onClick={() => navigate("/")}>
              Create a table
            </button>
          </div>
        </main>
      );
  }
}
