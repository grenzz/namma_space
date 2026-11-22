import { createHashRouter } from "react-router-dom";
import RouteError from "@/pages/RouteError";

export const router = createHashRouter([
  {
    errorElement: <RouteError />,
    children: [
      {
        path: "/",
        lazy: async () => {
          const { default: Component } = await import("@/pages/LandingPage");
          return { Component };
        },
      },
      {
        path: "/models",
        lazy: async () => {
          const { default: Component } = await import("@/pages/ModelsPage");
          return { Component };
        },
      },
      {
        path: "/:venueId",
        lazy: async () => {
          const { default: Component } = await import("@/pages/ViewerPage");
          return { Component };
        },
      },
      {
        path: "*",
        lazy: async () => {
          const { default: Component } = await import("@/pages/NotFoundPage");
          return { Component };
        },
      },
    ],
  },
]);
