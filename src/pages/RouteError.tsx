import { isRouteErrorResponse, useRouteError } from "react-router-dom";
import ErrorScreen from "@/components/ErrorScreen";

const reload = () => window.location.reload();

// Shown by the router when a page throws or its code fails to load
export default function RouteError() {
  const error = useRouteError();
  if (isRouteErrorResponse(error) && error.status === 404)
    return (
      <ErrorScreen
        code="404"
        title="That page doesn't exist"
        message="The address may be mistyped, or the page was removed. Open the gallery to keep exploring."
        primary={{ label: "Explore models", to: "/models" }}
        secondary={{ label: "Go home", to: "/" }}
      />
    );

  const text = error instanceof Error ? error.message : String(error);
  const offline =
    /dynamically imported module|Failed to fetch|Importing a module script failed|NetworkError/i.test(
      text,
    );

  return offline ? (
    <ErrorScreen
      title="The page failed to load"
      message="Part of the app couldn't be downloaded. Check your connection, then reload."
      primary={{ label: "Reload", onClick: reload }}
      secondary={{ label: "Go home", to: "/" }}
    />
  ) : (
    <ErrorScreen
      title="Something went wrong"
      message="This page hit an error it couldn't recover from. Reload to try again. If it keeps happening, report it on GitHub."
      detail={text}
      primary={{ label: "Reload", onClick: reload }}
      secondary={{ label: "Go home", to: "/" }}
    />
  );
}
