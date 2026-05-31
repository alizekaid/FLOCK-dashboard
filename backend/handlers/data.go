package handlers

import (
	"encoding/csv"
	"encoding/json"
	"fleet-dashboard/backend/utils"
	"fmt"
	"github.com/gofiber/fiber/v2"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"
)

type TrafficRequest struct {
	Source    string `json:"source"`
	Target    string `json:"target"`
	Bandwidth string `json:"bandwidth"`
	Duration  int    `json:"duration"`
}

type ThrottleRequest struct {
	Links     []string `json:"links"`
	Bandwidth string   `json:"bandwidth"`
	Reset     bool     `json:"reset"`
}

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

	header := mapCSVHeader(records)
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

		roundTime, roundTimestamp := trainingRoundTime(record, header, round)
		metrics = append(metrics, fiber.Map{
			"round":           round,
			"duration_s":      duration,
			"loss":            loss,
			"accuracy":        accuracy,
			"round_time":      roundTime,
			"round_timestamp": roundTimestamp,
		})
	}

	return c.JSON(metrics)
}

func mapCSVHeader(records [][]string) map[string]int {
	header := make(map[string]int)
	if len(records) == 0 {
		return header
	}
	for i, column := range records[0] {
		header[strings.ToLower(strings.TrimSpace(column))] = i
	}
	return header
}

func trainingRoundTime(record []string, header map[string]int, round int) (string, string) {
	for _, column := range []string{"time", "round_time", "completed_at", "timestamp", "created_at"} {
		if index, ok := header[column]; ok && index < len(record) {
			value := strings.TrimSpace(record[index])
			if value != "" {
				return formatRoundTime(value), value
			}
		}
	}

	statsPath := filepath.Join(utils.ProjectPath, "logs", fmt.Sprintf("client_stats_round_%d.json", round))
	if info, err := os.Stat(statsPath); err == nil {
		return info.ModTime().Format("15:04:05"), info.ModTime().Format(time.RFC3339)
	}

	return "", ""
}

func formatRoundTime(value string) string {
	for _, layout := range []string{
		time.RFC3339,
		"2006-01-02 15:04:05",
		"2006-01-02T15:04:05",
		"15:04:05",
		"15:04",
	} {
		if parsed, err := time.ParseInLocation(layout, value, time.Local); err == nil {
			return parsed.Format("15:04:05")
		}
	}
	return value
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

func CreateTraffic(c *fiber.Ctx) error {
	var req TrafficRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "Invalid request body"})
	}

	if req.Source == "" || req.Target == "" {
		return c.Status(400).JSON(fiber.Map{"error": "Source and Target are required"})
	}

	if req.Bandwidth == "" {
		req.Bandwidth = "20M"
	}
	if req.Duration <= 0 {
		req.Duration = 3600
	}

	// Generate standard host-to-host traffic logic (legacy)
	// Get target IP...
	topoPath := filepath.Join(utils.ProjectPath, "network/topology/topology.json")
	topoData, err := utils.ReadFile(topoPath)
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Failed to read topology to find labels"})
	}

	var topo struct {
		Hosts []struct {
			Name string `json:"name"`
			IP   string `json:"ip"`
		} `json:"hosts"`
	}
	if err := json.Unmarshal(topoData, &topo); err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Failed to parse topology"})
	}

	targetIP := ""
	for _, h := range topo.Hosts {
		if h.Name == req.Target {
			targetIP = h.IP
			break
		}
	}

	if targetIP == "" {
		return c.Status(400).JSON(fiber.Map{"error": fmt.Sprintf("Target host '%s' not found in topology", req.Target)})
	}

	// Find PIDs for source and target
	outSource, _ := exec.Command("sh", "-c", fmt.Sprintf("pgrep -f 'mininet:%s'", req.Source)).Output()
	sourcePid := strings.Split(strings.TrimSpace(string(outSource)), "\n")[0]

	outTarget, _ := exec.Command("sh", "-c", fmt.Sprintf("pgrep -f 'mininet:%s'", req.Target)).Output()
	targetPid := strings.Split(strings.TrimSpace(string(outTarget)), "\n")[0]

	if sourcePid == "" || targetPid == "" {
		return c.Status(500).JSON(fiber.Map{"error": fmt.Sprintf("Failed to find Mininet process PIDs for hosts %s or %s", req.Source, req.Target)})
	}

	// Prepare the command
	iperfCmd := fmt.Sprintf("iperf -c %s -u -b %s -t %d", targetIP, req.Bandwidth, req.Duration)
	cmdStr := fmt.Sprintf("sudo -n nsenter -n -t %s -- %s", sourcePid, iperfCmd)

	fmt.Printf("[Backend] Executing traffic command: %s\n", cmdStr)

	// Execute in background
	go func() {
		// First, start iperf server on target if not running
		serverCmdStr := fmt.Sprintf("sudo -n nsenter -n -t %s -- iperf -s -u", targetPid)
		exec.Command("sh", "-c", serverCmdStr+" &").Run()
		
		time.Sleep(1 * time.Second)

		cmd := exec.Command("sh", "-c", cmdStr)
		output, err := cmd.CombinedOutput()
		if err != nil {
			fmt.Printf("[Backend] Traffic command failed: %v, Output: %s\n", err, string(output))
		}
	}()

	return c.JSON(fiber.Map{
		"message": "Traffic generation started in background",
		"command": cmdStr,
		"source":  req.Source,
		"target":  req.Target,
	})
}

func ThrottleLinks(c *fiber.Ctx) error {
	var req ThrottleRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "Invalid request body"})
	}
	if len(req.Links) == 0 {
		return c.Status(400).JSON(fiber.Map{"error": "Links are required"})
	}
	if req.Bandwidth == "" && !req.Reset {
		req.Bandwidth = "5M"
	}

	linksStr := strings.Join(req.Links, ",")
	scriptPath := filepath.Join(utils.ProjectPath, "scripts/throttle_links.py")
	pythonPath := filepath.Join(utils.ProjectPath, "flwr-env/bin/python3")
	topoPath := filepath.Join(utils.ProjectPath, "network/topology/topology.json")

	var cmdStr string
	if req.Reset {
		cmdStr = fmt.Sprintf("sudo -n %s %s --links %s --reset --topo %s", pythonPath, scriptPath, linksStr, topoPath)
	} else {
		cmdStr = fmt.Sprintf("sudo -n %s %s --links %s --bandwidth %s --topo %s", pythonPath, scriptPath, linksStr, req.Bandwidth, topoPath)
	}

	fmt.Printf("[Backend] Throttle: %s\n", cmdStr)

	cmd := exec.Command("sh", "-c", cmdStr)
	output, err := cmd.CombinedOutput()
	outStr := string(output)
	fmt.Printf("[Backend] Throttle output: %s\n", outStr)

	if err != nil {
		errorMessage := fmt.Sprintf("Throttle script failed: %v", err)
		// Try to find a line starting with "Error:" in the output
		for _, line := range splitLines(outStr) {
			if strings.HasPrefix(strings.TrimSpace(line), "Error:") {
				errorMessage = strings.TrimSpace(line)
				break
			}
		}
		return c.Status(500).JSON(fiber.Map{
			"error":   errorMessage,
			"output":  outStr,
			"command": cmdStr,
		})
	}

	action := "throttled to " + req.Bandwidth
	if req.Reset {
		action = "reset to full bandwidth"
	}
	return c.JSON(fiber.Map{
		"message": fmt.Sprintf("Links %s", action),
		"links":   req.Links,
		"output":  outStr,
		"command": cmdStr,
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
