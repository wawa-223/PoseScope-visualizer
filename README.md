# PoseScope

**Egocentric Motion Analytics**

React、TypeScript 和 Vite 构建的第一视角视频与三维运动分析平台。支持在浏览器中打开真实 H2O、OpenAoE-2000h 与 EgoDex 转换数据包，并在视频、三维视图和数据检查器之间同步当前时间、帧号和标注。

仓库不分发 H2O 原始数据。未检测到 `local-data/h2o` 时，界面会显示官方下载与转换引导，不会再用旧合成 Demo 代替真实数据。H2O 数据可从 [ETH Zurich Research Collection](https://www.research-collection.ethz.ch/entities/researchdata/e629726a-b4df-4e4e-8474-9eb44eef98e2) 获取；使用前请阅读官方许可。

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
| Video Analysis | 打开本地视频或完整 H2O 转换数据包，逐帧步进、变速播放、拖动定位，并同步真实手部关键点与动作区间。 |
| 3D Analysis | 演示序列提供程序化三维场景；H2O 模式只显示真实坐标样本，未接入的三维渲染不会使用演示结果代替。 |
| Data Inspector | 显示统计摘要、JSON 结构和 NumPy 数值；打开 H2O 数据包后自动列出真实 manifest、NPZ 和动作文件。 |

全局 **DEMO DATA** 标记表示示例工作区。示意图由内置 ImageGen 生成，存放在 `public/demo/scene-*.jpg`。`DEMO-*.mp4` 由这些静态画面做缓慢缩放并编码而成。图层随时间更新，位置为手动布置的示意数据。MANO 风格图层和三维手部几何均由程序生成。

## 打开本地动态视频

1. 进入 **Video Analysis**，点击 **Open Local Video**。
2. 选择浏览器支持的 MP4 或 WebM。H.264 编码的 MP4 兼容性通常最好。
3. 平台读取视频时长和分辨率，时间轴帧率默认设为 30 FPS，可以在右侧修改。
4. 本地视频仅通过浏览器对象 URL 读取，不会复制到项目、构建产物或 GitHub。刷新页面后需要重新选择。

本地视频没有配套分析结果时，所有标注图层默认关闭，界面显示 **LOCAL VIDEO · NO ANNOTATIONS**，不会把程序化标注叠加到任意视频上。

## 打开真实 H2O 数据包

1. 使用 `tools/adapters/h2o/run_h2o_adapter.py` 将 `cam4` 序列转换为统一数据包。
2. 把转换后的目录放在 `local-data/h2o/<sequence-id>/`；每个目录应包含 `manifest.json`、`video.mp4`、NPZ 数组和 `actions.json`。
3. 运行 `npm run dev`。Dashboard 会自动扫描这些目录，展示真实的序列数、帧数、时长、动作标签和标注覆盖率。
4. 在 Dashboard 的 **Local H2O sequences** 列表中点击任意序列，即可直接进入同步的视频分析，无需再次选择目录或执行命令行。

仍可在 **Video Analysis** 中使用 **Open H2O Bundle** 手动选择项目外的转换目录。两种方式都只在本机读取文件；`local-data/` 已被 `.gitignore` 排除，不会上传到 GitHub。

H2O 模式会显示 **REAL H2O DATA**。真实图层包括手部关键点、MANO 代理网格、相机姿态、物体姿态和动作时间轴；三维页显示从 H2O 坐标数据计算的手部、相机和物体运动，不会用程序化轨迹冒充真实结果。

## 转换 OpenAoE 样本

`tools/adapters/open_aoe/` 提供 OpenAoE-2000h 离线适配器。它读取单个样本中的原视频、动作标注、MANO 参数和相机轨迹，输出与平台统一的数据包；详细命令见该目录的 `README.md`。输出建议放在 `local-data/open-aoe/<sample-id>/`，该目录不会进入 Git。

OpenAoE 数据包会明确区分“已有 MANO 参数”和“已生成 MANO 网格”：当前适配器不运行 MANO 模型，也不伪造三维关节点，因此清单中为 `manoParameters: true`、`manoMesh: false`、`handKeypoints3D: false`。动作区间、动作框、手别、文字描述和置信度均保留自原始标注。Dashboard 会自动发现 H2O、OpenAoE 和以后新增的数据集；分析页面保留统一的功能清单，不支持的项目会变灰且无法点击。

## 转换 EgoDex test set

`tools/adapters/egodex/` 读取 EgoDex 中成对的 `.hdf5` 与 `.mp4`，保留 ARKit 世界坐标下的相机、手部和上半身关节位姿、逐关节置信度、相机内参及整段语言任务描述。它不会生成源数据没有提供的 MANO 网格、物体姿态或动作框。单段及批量转换命令见该目录的 `README.md`，输出建议放在 `local-data/egodex/`。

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
- `src/data/h2oBundle.ts` 读取浏览器选择的 H2O 统一数据包，校验 manifest、解压 NPZ 并创建真实数据会话。
- `tools/adapters/h2o/` 包含离线 H2O 转换、帧对齐校验、合成测试和格式说明。
- `tools/adapters/open_aoe/` 转换 OpenAoE 视频、动作标注、MANO 参数和相机轨迹，并明确记录各项可视化能力。

## 版本

- `v0.1.0` 保存最初的完整前端原型。
- `v0.2.0` 增加本地动态视频、跨页面同步、数据解释和双主题。
- `v0.3.0` 增加 H2O 离线适配器、真实视频/关键点/动作图层、三维手部与相机轨迹、物体姿态和真实运动曲线。

查看第一版可执行 `git switch --detach v0.1.0`。返回当前开发分支前先确认工作区没有未提交改动。
