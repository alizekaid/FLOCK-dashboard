#!/bin/bash

# Federated Fleet Dashboard Startup Script

# 1. Kill any existing instances
pkill -f "go run main.go"
pkill -f "./server"

echo "🚀 Starting Federated Fleet Intelligence Backend..."

# 2. Start Go Backend
cd backend
go run main.go > ../backend.log 2>&1 &

echo "📡 Backend live on http://localhost:3001"
echo "🌐 Opening Dashboard in browser..."

# 3. Open Dashboard
sleep 3
xdg-open http://localhost:3001/dashboard || echo "Please open http://localhost:3001/dashboard in your browser."

echo "✅ Dashboard is now monitoring your fleet."
