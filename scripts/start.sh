#!/bin/bash
set -e

echo "=== Rice ==="
echo ""

# 检查 Node.js
if ! command -v node &> /dev/null; then
    echo "❌ Node.js 未安装，请先安装 Node.js 20+"
    exit 1
fi

echo "✓ Node.js: $(node --version)"

# 检查 pnpm
if ! command -v pnpm &> /dev/null; then
    echo "❌ pnpm 未安装，运行：corepack enable pnpm"
    exit 1
fi

echo "✓ pnpm: $(pnpm --version)"

# 安装依赖
echo ""
echo "正在安装依赖..."
pnpm install

echo ""
echo "=== 启动选项 ==="
echo ""
echo "1. 启动前端开发服务器 (Vite + React)"
echo "   访问：http://localhost:1420"
echo ""
echo "2. 运行所有测试"
echo ""
echo "3. 构建 Tauri 桌面应用"
echo ""
read -p "请选择 (1-3): " choice

case $choice in
    1)
        echo ""
        echo "启动开发服务器..."
        pnpm dev
        ;;
    2)
        echo ""
        echo "运行测试..."
        pnpm test
        ;;
    3)
        echo ""
        # 检查 Rust
        if command -v cargo &> /dev/null; then
            echo "✓ Rust: $(cargo --version)"
            echo "构建 Tauri 应用..."
            pnpm tauri build
        else
            echo "❌ Rust 未安装，无法构建 Tauri"
            echo "运行：curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh"
        fi
        ;;
    *)
        echo "无效选择"
        exit 1
        ;;
esac
