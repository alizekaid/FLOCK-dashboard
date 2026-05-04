package utils

import (
	"os"
	"path/filepath"
	"sort"
	"strings"
)

const ProjectPath = "/home/cihat/Downloads/flower-distributed_article1/flower-distributed"

func ReadFile(path string) ([]byte, error) {
	return os.ReadFile(path)
}

func GetLatestRoundFiles() ([]string, error) {
	logsDir := filepath.Join(ProjectPath, "logs")
	files, err := os.ReadDir(logsDir)
	if err != nil {
		return nil, err
	}

	var roundFiles []string
	for _, file := range files {
		if !file.IsDir() && strings.HasPrefix(file.Name(), "client_stats_round_") && strings.HasSuffix(file.Name(), ".json") {
			roundFiles = append(roundFiles, filepath.Join(logsDir, file.Name()))
		}
	}

	// Sort files to ensure logical order (round 1, round 2...)
	sort.Slice(roundFiles, func(i, j int) bool {
		return len(roundFiles[i]) < len(roundFiles[j]) || (len(roundFiles[i]) == len(roundFiles[j]) && roundFiles[i] < roundFiles[j])
	})

	return roundFiles, nil
}
