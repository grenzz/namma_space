import { createHashRouter } from "react-router-dom";

export const router = createHashRouter([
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
]);
