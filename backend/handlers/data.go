package handlers

import (
	"encoding/csv"
	"encoding/json"
	"fleet-dashboard/backend/utils"
	"fmt"
	"github.com/gofiber/fiber/v2"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
)

func GetTopology(c *fiber.Ctx) error {
	path := filepath.Join(utils.ProjectPath, "network/topology/topology.json")
	fmt.Printf("[Backend] Reading topology from: %s\n", path)
	data, err := utils.ReadFile(path)
	if err != nil {
		fmt.Printf("[Backend] Error reading topology: %v\n", err)
		return c.Status(500).JSON(fiber.Map{"error": fmt.Sprintf("Failed to read topology: %v", err)})
	}

	var result interface{}
	if err := json.Unmarshal(data, &result); err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Failed to parse topology JSON"})
	}

	return c.JSON(result)
}

func GetMetrics(c *fiber.Ctx) error {
	roundFiles, err := utils.GetLatestRoundFiles()
	if err != nil {
		fmt.Printf("[Backend] Error listing round files: %v\n", err)
		return c.Status(500).JSON(fiber.Map{"error": fmt.Sprintf("Failed to list round files: %v", err)})
	}
	fmt.Printf("[Backend] Found %d round stats files\n", len(roundFiles))

	selectedByRound := getSelectedClientsByRound()
	var allMetrics []interface{}
	for _, file := range roundFiles {
		data, err := os.ReadFile(file)
		if err != nil {
			fmt.Printf("[Backend] Error reading metrics file %s: %v\n", file, err)
			continue
		}
		var roundData map[string]map[string]interface{}
		if err := json.Unmarshal(data, &roundData); err == nil {
			roundNum := roundNumberFromFilename(file)
			selectedClients := selectedByRound[roundNum]
			for clientID, stats := range roundData {
				_, selected := selectedClients[clientID]
				stats["selected"] = selected
			}
			allMetrics = append(allMetrics, roundData)
		}
	}

	return c.JSON(allMetrics)
}

func getSelectedClientsByRound() map[int]map[string]bool {
	result := make(map[int]map[string]bool)
	logPath := filepath.Join(utils.ProjectPath, "logs/server.log")
	data, err := os.ReadFile(logPath)
	if err != nil {
		fmt.Printf("[Backend] Could not read selected client log: %v\n", err)
		return result
	}

	roundRe := regexp.MustCompile(`client_stats_round_(\d+)\.json`)
	selectedRe := regexp.MustCompile(`\[SELECTED\]\s*->\s*Client:\s*(c\d+)`)
	currentRound := 0
	for _, line := range splitLines(string(data)) {
		if match := roundRe.FindStringSubmatch(line); len(match) == 2 {
			if round, err := strconv.Atoi(match[1]); err == nil {
				currentRound = round
				if _, ok := result[currentRound]; !ok {
					result[currentRound] = make(map[string]bool)
				}
			}
			continue
		}

		if currentRound == 0 {
			continue
		}

		if match := selectedRe.FindStringSubmatch(line); len(match) == 2 {
			result[currentRound][match[1]] = true
		}
	}

	return result
}

func roundNumberFromFilename(file string) int {
	re := regexp.MustCompile(`client_stats_round_(\d+)\.json$`)
	match := re.FindStringSubmatch(filepath.Base(file))
	if len(match) != 2 {
		return 0
	}
	round, err := strconv.Atoi(match[1])
	if err != nil {
		return 0
	}
	return round
}

func GetTrainingMetrics(c *fiber.Ctx) error {
	path := filepath.Join(utils.ProjectPath, "logs/round_times.log")
	data, err := os.ReadFile(path)
	if err != nil {
		if os.IsNotExist(err) {
			return c.JSON([]fiber.Map{})
		}
		return c.Status(404).JSON(fiber.Map{"error": fmt.Sprintf("Training metrics not found: %v", err)})
	}

	reader := csv.NewReader(strings.NewReader(string(data)))
	records, err := reader.ReadAll()
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Failed to parse training metrics CSV"})
	}

	var metrics []fiber.Map
	for i, record := range records {
		if i == 0 || len(record) < 4 {
			continue
		}

		round, roundErr := strconv.Atoi(record[0])
		duration, durationErr := strconv.ParseFloat(record[1], 64)
		loss, lossErr := strconv.ParseFloat(record[2], 64)
		accuracy, accuracyErr := strconv.ParseFloat(record[3], 64)
		if roundErr != nil || durationErr != nil || lossErr != nil || accuracyErr != nil {
			continue
		}

		metrics = append(metrics, fiber.Map{
			"round":      round,
			"duration_s": duration,
			"loss":       loss,
			"accuracy":   accuracy,
		})
	}

	return c.JSON(metrics)
}

func GetSystemStatus(c *fiber.Ctx) error {
	usagePath := filepath.Join(utils.ProjectPath, "logs/usage_stats.json")
	usageData, err := os.ReadFile(usagePath)

	// Detect Controller
	controller := "Unknown"
	ryuLogPath := filepath.Join(utils.ProjectPath, "logs/ryu.log")
	if logData, err := os.ReadFile(ryuLogPath); err == nil {
		logStr := string(logData)
		if contains(logStr, "Bandwidth-Aware") {
			controller = "BW-Aware"
		} else if contains(logStr, "Network Manager") {
			controller = "Shortest Path"
		}
	}

	var traffic interface{}
	if err == nil {
		json.Unmarshal(usageData, &traffic)
	}

	return c.JSON(fiber.Map{
		"controller": controller,
		"traffic":    traffic,
	})
}

func contains(s, substr string) bool {
	// Simple manual contains or use strings package
	return len(s) >= len(substr) && func() bool {
		for i := 0; i <= len(s)-len(substr); i++ {
			if s[i:i+len(substr)] == substr {
				return true
			}
		}
		return false
	}()
}

func GetLogs(c *fiber.Ctx) error {
	source := c.Params("source", "simulation")
	var path string

	switch source {
	case "server":
		path = filepath.Join(utils.ProjectPath, "logs/server.log")
	case "ryu":
		path = filepath.Join(utils.ProjectPath, "logs/ryu.log")
	case "bw":
		path = filepath.Join(utils.ProjectPath, "logs/bw_controller.log")
	case "simulation":
		path = filepath.Join(utils.ProjectPath, "last_simulation.log")
	default:
		// Check if it's a client log (e.g. client_1)
		if len(source) > 7 && source[:7] == "client_" {
			path = filepath.Join(utils.ProjectPath, fmt.Sprintf("logs/%s.log", source))
		} else {
			path = filepath.Join(utils.ProjectPath, "last_simulation.log")
		}
	}

	data, err := utils.ReadFile(path)
	if err != nil {
		return c.Status(404).JSON(fiber.Map{"error": fmt.Sprintf("Log source '%s' not found", source)})
	}

	// Return last 100 lines for efficiency
	lines := string(data)
	allLines := splitLines(lines)
	start := 0
	if len(allLines) > 100 {
		start = len(allLines) - 100
	}

	return c.JSON(fiber.Map{
		"source": source,
		"logs":   allLines[start:],
	})
}

func splitLines(s string) []string {
	var lines []string
	curr := ""
	for _, r := range s {
		if r == '\n' {
			lines = append(lines, curr)
			curr = ""
		} else {
			curr += string(r)
		}
	}
	if curr != "" {
		lines = append(lines, curr)
	}
	return lines
}
