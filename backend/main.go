package main

import (
	"fleet-dashboard/backend/handlers"
	"github.com/gofiber/fiber/v2"
	"github.com/gofiber/fiber/v2/middleware/cors"
	"log"
)

func main() {
	app := fiber.New()

	// Middleware
	app.Use(cors.New())

	// Routes
	app.Get("/api/topology", handlers.GetTopology)
	app.Get("/api/metrics", handlers.GetMetrics)
	app.Get("/api/training-metrics", handlers.GetTrainingMetrics)
	app.Get("/api/system", handlers.GetSystemStatus)
	app.Get("/api/logs", handlers.GetLogs)
	app.Get("/api/logs/:source", handlers.GetLogs)
	app.Post("/api/traffic", handlers.CreateTraffic)
	app.Post("/api/throttle", handlers.ThrottleLinks)

	// Serve static assets and dashboard HTML
	app.Static("/assets", "../assets")
	app.Get("/logo.svg", func(c *fiber.Ctx) error {
		return c.SendFile("../logo.svg")
	})
	app.Get("/dashboard", func(c *fiber.Ctx) error {
		return c.SendFile("../dashboard.html")
	})

	log.Fatal(app.Listen(":3001"))
}
