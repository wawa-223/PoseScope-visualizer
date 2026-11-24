# EGO-Smith Visual Analytics

React、TypeScript 和 Vite 构建的科研视频分析前端原型。v0.2 支持在浏览器中打开本地动态视频，并在视频、三维视图和数据检查器之间同步当前时间和帧号。

## 本地启动

使用 Node.js 22 或更新版本。新检出的项目需要先在项目目录运行 `npm install`。

Windows 命令提示符（CMD）跨盘进入项目目录时使用 `cd /d`。

```bat
cd /d "F:\ego\egosmith-visualizer"
npm run dev
```

PowerShell 中使用以下命令。

```powershell
Set-Location 'F:\ego\egosmith-visualizer'
npm.cmd run dev
```

在浏览器打开终端显示的地址，默认是 `http://127.0.0.1:5173/`。三维视图需要浏览器支持 WebGL 2。

```powershell
npm run check   # TypeScript 类型检查
npm run build   # 构建至 dist/
npm run preview # 预览已构建版本
```

## 页面与数据来源

| 页面 | 功能 |
| --- | --- |
| Dashboard | 汇总视频、帧数、时长与示意采集日期。支持搜索、按类别筛选、分页和导出 JSON 清单。 |
| Video Analysis | 打开本地 MP4 或 WebM，逐帧步进、变速播放、拖动进度和时间轴定位。提供手部关键点、MANO 风格网格、相机姿态和动作标签四个可独立切换的示意图层。 |
| 3D Analysis | 查看程序化左右手模型、相机视锥和三条轨迹。与视频页共享当前时间，支持旋转、缩放、平移、图层开关、播放和曲线定位。 |
| Data Inspector | 解释示例文件的用途、维度和单位，显示统计摘要、轨迹预览、JSON 结构和原始数值。也可在浏览器中打开设备上的 NPY、NPZ、JSON 文件。 |

全局 **DEMO DATA** 标记表示示例工作区。示意图由内置 ImageGen 生成，存放在 `public/demo/scene-*.jpg`。`DEMO-*.mp4` 由这些静态画面做缓慢缩放并编码而成。图层随时间更新，位置为手动布置的示意数据。MANO 风格图层和三维手部几何均由程序生成。

## 打开本地动态视频

1. 进入 **Video Analysis**，点击 **Open Local Video**。
2. 选择浏览器支持的 MP4 或 WebM。H.264 编码的 MP4 兼容性通常最好。
3. 平台读取视频时长和分辨率，时间轴帧率默认设为 30 FPS，可以在右侧修改。
4. 本地视频仅通过浏览器对象 URL 读取，不会复制到项目、构建产物或 GitHub。刷新页面后需要重新选择。

本地视频尚无 EgoSmith 输出时，关键点、网格、相机姿态、轨迹和数组仍是程序化示意数据。界面会显示 **LOCAL VIDEO · DEMO LABELS**，避免将其误认为真实处理结果。

右上角按钮可在蓝灰深色和浅色主题之间切换，选择会保存在当前浏览器中。

<details>
<summary>ImageGen 提示词</summary>

> Use case: photorealistic-natural. Asset type: research video dataset preview contact sheet. Produce one landscape 1536x1024 contact sheet with exactly 6 equally sized edge-to-edge photos in a strict 3-column by 2-row grid; no borders, dividers, text, lettering or watermark. Every photo is a distinct body-worn egocentric camera frame with actual human forearms and hands naturally entering from bottom of the frame, close to each other, manipulating objects on a tabletop. Observational research footage look, natural understated exposure, realistic everyday work surfaces, objects readable at thumbnail size. Top left: hands tightening a bolt on a metal assembly at a warm industrial workbench, tools around the edges. Top center: hands chopping a tomato on a kitchen cutting board. Top right: hands arranging small cardboard parcels on a gray packing table. Bottom left: hands pouring coffee into a white cup on a wood counter. Bottom center: hands connecting wires on a blue electronics mat. Bottom right: hands threading a bolt through a metal bracket on a pale oak workbench. Keep three perfectly aligned columns and two perfectly aligned rows, distinct colors between scenes. All six cells entirely filled with the respective photo.

</details>

本地文件预览支持 JSON、数值或布尔型 NPY，以及包含这类数组的 NPZ。单个文件上限为 24 MiB。NPZ 预览最多解压 128 个数组，解压总量上限为 24 MiB。

## 接入真实数据的位置

- `src/data/dataset.ts` 定义序列元数据、视频地址、帧率和动作区间，可替换为读取数据清单的适配层。
- `src/data/motion.ts` 提供三维手部关键点、相机姿态和运动轨迹。接入时统一空间坐标、单位和帧索引。
- `src/components/VideoOverlay.tsx` 负责绘制视频图层。可接入逐帧二维关节点、网格投影、置信度及数据有效区间。
- `src/data/arrayFiles.ts` 负责文件解码。示例与本地文件通过 `InspectableFile` 提供字节，未来可以沿用该接口读取数据集文件。

## 版本

- `v0.1.0` 保存最初的完整前端原型。
- `v0.2.0` 增加本地动态视频、跨页面同步、数据解释和双主题。

查看第一版可执行 `git switch --detach v0.1.0`。返回当前开发分支前先确认工作区没有未提交改动。
