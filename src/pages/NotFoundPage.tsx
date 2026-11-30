import ErrorScreen from "@/components/ErrorScreen";

export default function NotFoundPage() {
  return (
    <ErrorScreen
      code="404"
      title="That page doesn't exist"
      message="The address may be mistyped, or the page was removed. Open the gallery to keep exploring."
      primary={{ label: "Explore models", to: "/models" }}
      secondary={{ label: "Go home", to: "/" }}
    />
  );
}
