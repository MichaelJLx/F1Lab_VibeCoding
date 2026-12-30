<div align="center">

# Formula one

**浏览器端方程式赛车动力学与遥测平台**

赛车检视 · 自主驾驶 · 走线寻优 · 空气动力学 · 实时遥测

[实机画面](#实机画面) · [快速开始](#快速开始) · [功能与进度](#功能与进度) · [技术架构](#技术架构) · [项目结构](#项目结构) · [开发与验证](#开发与验证)

</div>

## 实机画面

[盔顶俯视图](outputs/2026-12-30_13_盔顶涂装与车轮动感/helmet-top.jpg) · [288 km/h 头盔视角](outputs/2026-12-30_13_盔顶涂装与车轮动感/spa-helmet.jpg) · [斯帕加速与前轮特写视频](outputs/2026-12-30_13_盔顶涂装与车轮动感/spa-wheel-motion.mp4)

[![RB22 座舱特写。珍珠白盔顶一侧的青蓝曲线和金色细线延伸至后扰流板](outputs/2026-12-30_13_盔顶涂装与车轮动感/cockpit.jpg)](outputs/2026-12-30_13_盔顶涂装与车轮动感/cockpit.jpg)

<table>
  <tr>
    <td width="50%" align="center">
      <a href="outputs/2026-12-30_12_悬挂雨战与光影/spa-rain.jpg"><img src="outputs/2026-12-30_12_悬挂雨战与光影/spa-rain.jpg" alt="斯帕大雨中的高速尾流，中央与两侧尾灯照亮轮胎及扩散器卷起的水雾"></a>
      <br><b>斯帕 · 雨天追车</b>
    </td>
    <td width="50%" align="center">
      <a href="outputs/2026-12-30_11_README实机截图/monaco-helmet.jpg"><img src="outputs/2026-12-30_11_README实机截图/monaco-helmet.jpg" alt="从车手头盔内看向摩纳哥隧道右弯，方向盘显示 5 挡、192 km/h"></a>
      <br><b>摩纳哥 · 隧道内的头盔视角</b>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <a href="outputs/2026-12-30_11_README实机截图/spa-raidillon.jpg"><img src="outputs/2026-12-30_11_README实机截图/spa-raidillon.jpg" alt="低机位迎拍赛车登上 Raidillon，后方可见山谷、林带和红黄路肩"></a>
      <br><b>斯帕 · Raidillon 坡顶</b>
    </td>
    <td width="50%" align="center">
      <a href="outputs/2026-12-30_11_README实机截图/spa-telemetry.jpg"><img src="outputs/2026-12-30_11_README实机截图/spa-telemetry.jpg" alt="斯帕高速行驶中的空气流场、前后轴下压力、四轮状态和最近 400 米车速与踏板曲线"></a>
      <br><b>270 km/h · 空气流场与实时遥测</b>
    </td>
  </tr>
</table>

以上画面均截自浏览器中的模拟器。座舱和外景使用自定义机位，点击图片可查看 1920 × 1080 原图。斯帕视频按固定模拟步长逐帧录制，前 15 秒从头盔内看出弯加速，随后切到前轮特写。视频的 60 fps 仅为回放帧率。

## 模型、开放数据与第三方署名

| 资源 | 作者与来源 | 项目用途及许可 |
| --- | --- | --- |
| **2026 Redbull RB22** | Dave Love（Tyler_Dave），[Sketchfab 原作](https://sketchfab.com/3d-models/2026-redbull-rb22-0a3d24a58e0549d591a5a48c22eec383) · [AgentiLoop/F1 上游版本](https://github.com/AgentiLoop/F1) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。上游调整了金色紧固件贴图。Formula one 保留原涂装，烘焙模型变换，按 1.90 m 参考宽度缩放，并绑定车轮、主动翼与悬架。[修改与署名记录](vehicles/rb22/sources/UPSTREAM-CREDITS.md) · [模型清单](public/vehicles/rb22/manifest.json) |
| [白衣车手](public/drivers/white-suit.glb) | [Mint 赛车服](https://mint.gg/free-3d-models/race-car-driver-character) · [Miodrag Sejic 手部](https://github.com/GodotVR/godot-xr-tools/blob/6fc5361db295c12b5e51ee5b9fee09751a4458e7/addons/godot-xr-tools/hands/License.md) | CC0。改为坐姿、重绘服装、绑定手腕与双肘，预制握持及拨片姿态。头盔与护颈由项目构建 |
| 赛道近景材质 | [Poly Haven](https://polyhaven.com/textures) · [作者及各贴图来源](docs/sources.md#赛道近景材质) | [CC0](https://polyhaven.com/license)。[本地贴图](public/materials/)用于柏油、混凝土、金属与缓冲区地表 |
| 24 站平面布局 | Tomislav Bacinger，[f1-circuits](https://github.com/bacinger/f1-circuits) | 经纬度中心线用于生成缩略图、三维路带和发车格。[MIT](references/circuits/layouts/LICENSE-layout.md) |
| 24 站维修区道路 | © OpenStreetMap contributors · [Spa 原始道路](https://www.openstreetmap.org/way/323851541) · [各站道路数据](circuits/) | 按各赛道独立道路铺设入口、限速段、车位、出口与并线段。[ODbL 1.0](https://www.openstreetmap.org/copyright) |
| 弯号、计时线与直道区 | [F1 Sensor](https://github.com/Nicxe/f1_sensor) · [MultiViewer 地图](https://api.multiviewer.app/api/v1/circuits) · FIA 分站赛事图 | 配准起终点、弯道、分段与直道激活位置。[MIT 署名](references/circuits/annotations/LICENSE) · [地图来源及配准结果](circuits/) |
| 地形与高程 | [Mapzen Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) · [Open Topo Data / EU-DEM](https://www.opentopodata.org/datasets/eudem/) | Mapzen 瓦片生成其余 23 站的纵坡；Spa 另存有 EU-DEM 25 m 采样。地形数据按地区保留原提供方署名。[Mapzen 数据提供方与使用条件](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) |
| 翼面风洞压力 | Ladson、Hill 与 Johnson，NASA TM 100526 | NACA 0012 双面压力测点用于翼面 Cp 配色与吸力面烟流速度参考。[实验数据与验证说明](https://tmbwg.github.io/turbmodels/naca0012_val.html) |
| 比赛遥测 | [OpenF1](https://openf1.org/)，逐站记录实际年份与场次 | 24 站归档参考圈、分段、车速与位置样本；保留 Spa 2024 年历史配准与节奏基准。[逐站资料](circuits/) · [年份与回退说明](docs/sources.md#全赛道资料归档) |
| 车辆动力学参考 | Juan Manzanero / Fastest-lap · TUM Institute of Automotive Technology | 历史 F1 拟合参数、通用赛车模型和轨迹优化配置。[Fastest-lap · MIT](references/vehicle-dynamics/fastest-lap_LICENSE) · [Open-Car-Dynamics · Apache-2.0](references/vehicle-dynamics/TUM_OCD_LICENSE) · [轨迹优化 · LGPL-3.0](references/vehicle-dynamics/TUM_trajectory_LICENSE) |

**赛事与技术文献**　FIA 赛道清单、分站赛事图、Spa 官方地图和赛事指南用于定位路宽、高程锚点、主动翼区间及刹车距离牌。Dallara F308 手册用于动力学查阅，开放再分发许可尚未核实。[逐项来源与赛道定位](docs/sources.md) · [动力学参考文献](docs/vehicle-dynamics.md)

**开源软件**

| 用途 | 项目与许可 |
| --- | --- |
| 页面与三维渲染 | React、React DOM、Three.js（MIT） |
| 开发与构建 | Vite、DefinitelyTyped 类型定义（MIT）；TypeScript（Apache-2.0） |
| 模型处理与校验 | glTF Transform、meshoptimizer（MIT）；Khronos glTF Validator（Apache-2.0） |
| 赛道与贴图处理 | NumPy、SciPy（BSD-3-Clause）；Pillow（HPND） |

前端依赖的锁定版本见 [package-lock.json](package-lock.json)，数据处理环境见 [Python 依赖清单](scripts/requirements.txt)。Formula one 用于个人学习与非商业演示，项目自身代码尚未指定开源许可证。

## 🏎️ 项目概览

Formula one 将赛车模型、赛道、驾驶策略和遥测放在同一个三维场景中。以 RB22 为车辆载体，围绕四轮动力学、连续弯走线选择与空力可视化构建可交互的驾驶研究环境。

界面采用白色与 Papaya 橙。顶栏可以切换赛道、天气和视角，设置圈数并控制运行。底栏分为轮胎管理、驾驶策略、空力与行车线、平台模式、圈速遥测。小地图、宽幅遥测和圆形码表组成底部 HUD，遥测与控制栏可分别收起。

<a id="快速开始"></a>
## ⚡ 快速开始

**环境：** Node.js `^20.19.0` 或 `>=22.12.0`，支持 WebGL 2 的浏览器。

```sh
git clone https://github.com/MichaelJLx/F1Lab_VibeCoding.git
cd F1Lab_VibeCoding
npm ci
npm run dev
```

打开终端显示的本地地址，默认 `http://127.0.0.1:5173`。首屏显示 24 站赛道目录；点击卡片进入赛道，车辆从维修区待发。在顶栏设置飞驰圈数并点击 **发车**，比赛可暂停、继续或重置。再次点击赛道名称即可切换赛道。

选定赛道后才加载约 15 MB 的赛车模型及该站数据。首次进入和切换赛道时默认使用车尾视角。重置保留当前发车方式以及已选的车载或头盔视角。中央实时遥测默认收起，底部控制栏默认展开。生产构建使用 `npm run build`，产物位于 `dist/`。

<a id="功能与进度"></a>
## 🧭 功能与进度

| 任务标识 | 主题 | 状态 | 更新日期 | 当前实现 |
| --- | --- | --- | --- | --- |
| 2026-12-30_13_盔顶涂装与车轮动感 | 非对称盔顶涂装、四轮独立旋转模糊与弯道回放 | 已完成 | 2026-12-30 | [座舱](outputs/2026-12-30_13_盔顶涂装与车轮动感/cockpit.jpg) · [俯视](outputs/2026-12-30_13_盔顶涂装与车轮动感/helmet-top.jpg) · [斯帕实机视频](outputs/2026-12-30_13_盔顶涂装与车轮动感/spa-wheel-motion.mp4) |
| 2026-12-30_12_悬挂雨战与光影 | 四轮悬挂、车身水迹、尾灯与水雾、头盔和赛道光影 | 已完成 | 2026-12-30 | [实机对照与帧时间（历史版本）](outputs/2026-12-30_12_悬挂雨战与光影/实机对照.html) · [雨天追车](outputs/2026-12-30_12_悬挂雨战与光影/spa-rain.jpg) |
| 2026-12-30_11_README实机截图 | 座舱、雨天追车、隧道、坡顶与实时遥测 | 已完成 | 2026-12-30 | [实机画面](#实机画面) · [五张原图（历史版本）](outputs/2026-12-30_11_README实机截图/) |
| 2026-12-30_10_车手联动与平台优化 | 白衣车手、腕部动作、隧道朝向与渲染开销 | 已完成 | 2026-12-30 | [同帧对照与声音方案](outputs/2026-12-30_10_车手联动与平台优化/车手与隧道实测.html) · [头盔视角实机](outputs/2026-12-30_10_车手联动与平台优化/头盔视角实机.jpg) · [车手动作](src/scene/vehicle/Driver.ts) |
| 2026-12-30_09_全赛道环境与雨天光学 | 24 站环境、雨天水珠散射与转播避让 | 已完成 | 2026-12-30 | [全赛道环境实测](outputs/2026-12-30_09_全赛道环境与雨天光学/全赛道环境实测.html) · [镜片散射](src/scene/camera/WetOptics.ts) · [转播机位](src/scene/camera/Broadcast.ts) |
| 2026-12-30_08_斯帕光照与环境 | 斯帕光照、柏油和路肩磨耗、林带、维修楼与头盔镜片 | 已完成 | 2026-12-30 | [斯帕阶段对照与驾驶短测（历史版本）](outputs/2026-12-30_08_斯帕光照与环境/斯帕环境对比.html) · [场景光照](src/scene/environment/SpaLight.ts) · [镜片](src/scene/camera/CameraOptics.ts) |
| 2026-12-30_07_BlindCrest环境与光照 | Blind Crest 环境、光照与路面研究 | 已完成 | 2026-12-30 | [四段实机画面与斯帕改进建议](outputs/2026-12-30_07_BlindCrest环境与光照/Blind%20Crest%20环境与光照研究.html) |
| 2026-12-30_06_赛道建筑抗闪烁 | 24 站看台、维修楼、龙门架和标牌抗闪烁 | 已完成 | 2026-12-30 | [斯帕同机位对比](outputs/2026-12-30_06_赛道建筑抗闪烁/斯帕建筑对比.html) · [建筑](src/scene/environment/CircuitBuildings.ts) · [回归检查](tests/visualization/presentation.ts) |
| 2026-12-30_05_曲面镜片与车身挂水 | 曲面镜片、分天气风场、雨滴落地和车身挂水 | 已完成 | 2026-12-30 | [工况](#赛道工况) · [镜片](src/scene/camera/LensRain.ts) · [车身](src/scene/vehicle/BodyWeather.ts) |
| 2026-12-30_04_湿柏油与镜片撞雨 | 24 站近景材质、设施阴影、湿柏油与镜片撞雨 | 已完成 | 2026-12-30 | [近景材质](src/scene/environment/TrackMaterials.ts) · [赛道工况](#赛道工况) · [镜片](src/scene/camera/LensRain.ts) |
| 2026-12-30_03_雨景与跟车镜头 | 雨景、镜片、轮胎与车尾机位 | 已完成 | 2026-12-30 | [雨天视野](#赛道工况) · [跟车镜头](src/scene/camera/ChaseMount.ts) · [轮胎管理](src/ui/controls/VehicleStatus.tsx) |
| 2026-12-30_02_天气与发车 | 降雨、湿地反射、控制台和离合起步 | 已完成 | 2026-12-30 | [天气](#赛道工况) · [控制台](src/app/App.tsx) · [发车](src/ui/controls/GridStart.tsx) |
| 2026-12-30_01_多工况物理 | 干湿路面、轮胎热传递、相对来流和动力响应 | 已完成 | 2026-12-30 | [使用说明](#赛道工况) · [标定依据](docs/sources.md) · [全赛道回归](tests/runners/circuits.ts) |
| 2026-12-29_08_整车物理校核 | 24 站空力、四轮受力与温度、动力回收及驾驶策略 | 已完成 | 2026-12-30 | [整车模型](src/simulation/vehicle/) · [模拟车手](src/simulation/driving/Cruise.ts) · [物理回归](tests/vehicle/physics.ts) |
| 2026-12-29_07_Spa转向与帧平顺性 | Spa 出入站走线、全车转向与出弯控制、画面平滑和渲染开销 | 已完成 | 2026-12-29 | [车手控制](src/simulation/driving/Cruise.ts) · [车身插值](src/scene/vehicle/CarMotion.ts) · [整圈回归](tests/runners/reference-lap.ts) · [画面回归](tests/visualization/presentation.ts) |
| 2026-12-29_06_全赛道边界修复与复检 | 24 站道路边界、隔墙、标牌、孤立路肩和碰撞同步，逐米相机复检 | 已完成 | 2026-12-29 | [当前报告与逐米回放](outputs/2026-12-29_06_全赛道边界修复与复检/边界复检.html) · [边界生成](src/scene/environment/landscape.worker.ts) · [回归检查](tests/visualization/presentation.ts) |
| 2026-12-29_05_全赛道相机巡检 | 24 站主路及维修道逐米相机检查，含护墙、路肩和标牌 | 已完成 | 2026-12-29 | 历史回放仅保留在本地，线上请查看[修复后复检报告](outputs/2026-12-29_06_全赛道边界修复与复检/边界复检.html) |
| 2026-12-29_04_赛道环境与直道模式 | 四轮胎温布局、Spa 直道模式与 24 站场景衔接 | 已完成 | 2026-12-29 | [控制台](src/ui/controls/VehicleStatus.tsx) · [直道模式](src/simulation/driving/Cruise.ts) · [赛道场景](src/scene/environment/) · [逐站检查](tests/visualization/presentation.ts) |
| 2026-12-29_03_轮胎温度与车手调校 | 四轮胎温、配方圈速差异与斯帕进攻策略 | 已完成 | 2026-12-29 | [轮胎模型](src/simulation/vehicle/Tyre.ts) · [控制台](src/ui/controls/VehicleStatus.tsx) · [车手策略](src/simulation/driving/Cruise.ts) · [联动测试](tests/vehicle/tyre-controls.ts) |
| 2026-12-29_02_斯帕走线与学习 | 斯帕车手走线寻优、赛道边界与跨圈学习 | 已完成 | 2026-12-29 | [路线策略](src/simulation/driving/KerbLine.ts) · [驾驶控制](src/simulation/driving/Cruise.ts) · [整圈验证](tests/runners/reference-lap.ts) |
| 2026-12-29_01_赛道路缘与碰撞 | 24 站道路平顺性、地表衔接与近场碰撞 | 已完成 | 2026-12-29 | [场景](src/scene/environment/) · [接地与碰撞](src/tracks/) · [逐站校验](tests/visualization/presentation.ts) |

| 模块 | 当前能力 |
| --- | --- |
| **赛道浏览** | 24 站目录、独立维修区与完整跑圈；各站共用四轮动力学、ERS、轮胎与主动翼规则 |
| **日光与阴影** | 全赛道使用随行驶时间变化的太阳光、天空反射与 ACES 电影色调映射。车辆实时投影。固定设施和树冠采用远近两层独立缓存，沿镜头正前方约 216 米开始淡出，约 272 米淡完，随镜头移动、光照变化、标牌倒伏或复位刷新。遇到连续或间歇性掉帧时逐档降低三维场景分辨率，帧率稳定后逐档恢复。画布尺寸和仪表界面保持不变 |
| **24 站场景** | 每站按公布圈长校准三维中心线，左右两侧按里程分别配置路肩、草地、砂石床、沙地、铺装和护墙。林带、建筑立面、看台座席和车库门窗用贴图表现细节，近场保留接地和碰撞。独立处理 Spa 双维修区、铃鹿立交、摩纳哥隧道及亚斯码头出站下穿。[逐站数据及精度说明](docs/sources.md#全赛道环境与精度) |
| **平台模式** | 默认「模拟」，点击顶栏发车后系统从维修区自动驾驶。「手动」将车辆移至发车格，目前仅开放离合起步。发车后系统接管转向、油门和制动 |
| **手动发车** | 按住空格或底栏离合按钮。预备 1 秒后，五组红灯每秒亮一组。全亮后随机等待 **0.1–3.5 秒**，红灯全部熄灭时松开。提前松开算抢跑，重新按住即可重试。反应时间从熄灯帧算至松开，在「平台模式」以毫秒显示并计入首圈 |
| **驾驶流程** | 维修区出站、按赛道正赛圈数上限设置有效飞驰圈与进站；撞到实体护墙或四轮完全越界后自动复位，本圈作废且不占有效圈数 |
| **走线规划** | 全赛道按弯道与连续弯分组，联合比较入弯位置、弯心时机与出弯走线，以整组通过时间筛选 |
| **车手与镜头** | 各机位共用一名白衣车手。头盔镜头随颈部转动，向弯心前看。手腕跟随前臂，手指控制升降挡和发车离合拨片。查看[13 组同步转角对照](outputs/2026-12-30_10_车手联动与平台优化/车手与隧道实测.html)。同页记录摩纳哥主隧道左侧开敞、右侧实墙的修正，声音仅提供方案 |
| **转向与画面同步** | 车手根据前方走线、横向偏差和侧滑调整转向，出弯时按后轮抓地逐步给油。车身、悬挂、车轮与跟车镜头在相邻的 240 Hz 物理步之间同步插值。斯帕出入站圈与飞驰圈共用平滑走线算法，出入站圈不主动压肩 |
| **斯帕极限推进** | 19 个弯分成 8 组，比较只用沥青和不同路肩余量的路线。车手尝试更晚刹车、提高弯心速度和提早给油，按弯组用时和出弯后最多 120 米的预计用时选线。压肩本身没有奖励。后轮抓地力下降时，车手会根据转向角和侧滑调整给油 |
| **跨圈调整** | 保留各组历史安全最快策略，与小步探索逐项比较；失误后回退并缩小探索步长；行车线显示当前预测路线，开关只影响显示，后台保留完整候选策略比较 |
| **车辆动力学** | 四轮按各自轮载、胎压和路面分配纵横向抓地力，联动车身横摆、悬架、制动、差速器、八速传动及主动翼 |
| **车轮动感** | 四轮分别按角速度和相机曝光时间计算旋转模糊。高速时，胎侧字样沿圆周拖成色带，胎面细纹与轮辋高光逐渐融合。单轮抱死时该轮恢复清晰，暂停时四轮都可静态检视。弯道回放使用记录的轮速和转角 |
| **轮胎与悬挂** | 单轮抱死平斑随胎面旋转、摩擦白烟、四轮独立弹簧与渐进限位、胎面接地形变和悬架连杆联动。快速压肩时降低阻尼，左右轮一起压缩时追加支撑。底盘采用 0.22° 前低后高的静态倾角，每秒采样 240 次路面。10 个接触点共同计算支撑力与摩擦功，只有金属滑块擦地时产生带反弹拖尾的火花 |
| **能源与轮胎** | 两个消耗开关默认关闭，保持满电、零磨损和各配方的最佳胎温。胎温以 °C 显示在俯视图对应轮胎旁，蓝色偏冷，绿色处于工作区间，橙红色过热。仅有效飞驰圈可部署 ERS，开启消耗时仍可制动回收 |
| **直道模式** | 干地飞驰圈按各站标牌对应区间控制主动翼。Spa 出站圈驶出末弯后，在 6846.45 米处的 SLM ON 牌开始展开，保持至跨过计时线。制动、进站和无效圈限制仍生效 |
| **空力展示** | 上游烟流、车身绕流、底板通道与尾流；独立 Cp 车身着色，关闭后恢复涂装，四轮保持原材质 |
| **实时遥测** | 最近 400 m 的车速／踏板、气动、底盘曲线；上一飞驰圈同位置对比、最快圈与差距、分段配色及理论最快圈 |
| **车内仪表** | 20 Hz 实时车速、挡位、转速、圈时与差距、ERS 充放电、空力模式、四轮温度／胎压／磨损；实体 LED 随转速点亮，回放读取对应时刻数据 |
| **车辆警示灯** | 湿地、出场、回场、无效圈与维修区前后同步 2 Hz。干地开启 ERS 消耗的飞驰圈正常行驶熄灯，滑行回收仅尾灯 2 Hz、制动仅尾灯 4 Hz。关闭 ERS 消耗时保留尾灯展示闪烁。频率为模拟设定 |
| **观看与检视** | 头盔、车载、车尾及赛道转播，支持部件点选与指定弯段回放 |

赛道布局、维修区道路与赛事图的来源见 [素材与赛道来源](docs/sources.md)。

在底栏可切换胎压单位（PSI、BAR、kPa）、选择五种轮胎配方或点击「换新胎」。配方同步影响驾驶规划、轮胎抓地力、磨损与侧壁色环。换胎恢复胎压并清除磨损和平斑，保留当前圈次、里程与车轮转动。每个轮位旁的大号百分比为磨损，与车图上的轮胎同步由绿渐变到橙、红。外侧上行显示胎压，下行显示摄氏胎温。蓝、绿、橙红分别表示低于、处于和高于当前配方的工作温区。「行车线」控制路线显示。主动翼由车辆自动控制。弯号、刹车距离、直道模式和维修区标牌默认固定在道路边缘。机位从顶栏切换。底栏高度为 136 px，窄屏可横向滚动切换分区。

### 赛道工况

在顶栏选择天气，行驶中或暂停时也可切换。按住离合发车和过弯回放期间暂时锁定。切换赛道保留天气类型和轮胎配方。要体验暖胎、磨损和电量管理，请在「驾驶策略」开启「轮胎磨损」和「ERS 消耗」。

进入赛道、换站或切换天气时，系统在对应范围内重新抽取风速和方向。顶栏箭头表示风吹往的方向，地图上方为 0°，顺时针读数。悬停可查看具体角度。一次抽取后，地图上的风保持稳定，转弯时相对车身的迎风和横风分量随之改变。换胎、暂停、重置赛车和换镜头保留当前风。下表为模拟预设，未接入实时气象数据。

| 工况 | 气温 / 路温 | 风速（m/s） | 等效水膜 | 自动配胎 |
| --- | --- | --- | --- | --- |
| 晴天 | 15 / 32°C | 0.5–2.4 | 无 | 保留干胎，从雨胎切回时选软胎 |
| 高温干地 | 34 / 52°C | 1.1–3.5 | 无 | 同干地 |
| 有风 | 15 / 32°C | 5.5–9.0 | 无 | 同干地 |
| 小雨 | 18 / 21°C | 1.7–4.5 | 0.28 mm | 绿 · 半雨胎 |
| 大雨 | 14 / 16°C | 2.4–5.6 | 1.15 mm | 蓝 · 全雨胎 |
| 大雨有风 | 14 / 16°C | 6.2–9.2 | 1.15 mm | 蓝 · 全雨胎 |

可以手动改配方对比。水膜越厚，车速越高，轮胎排水越困难。沟槽磨损和胎压也会影响可用抓地力。关闭磨损仍保留水膜影响。湿滑时路肩附着力进一步下降，车手提早减速，车轮带起水雾，警示灯闪烁。车辆、轮胎、试跑、下一圈规划和雨景共用本次天气输入。逐弯排水、局部积水深度差和车轮压出的干线尚未纳入抓地力计算。

- **头盔和车载镜头**使用[独立水珠与水膜](src/scene/camera/LensRain.ts)。雨滴在镜片各处独立撞击，先铺开、回缩并短暂附着。头盔水珠和折射共用倾斜的双曲率面罩。每个落点把[相对来流](src/scene/effects/RainFrame.ts)、重力和惯性力投影到当地切面，考虑车速、侧滑、横摆、制动、侧风和转头。较小的水珠容易滞留，达到附着阈值后才滑动。车载镜头使用平面保护玻璃。残留水膜会引起局部折射、散射和失焦，雨天镜头叠加轻微颗粒。经过已标注的隧道时停止新增雨滴，残留水膜继续消退。
- **[车身水珠和污迹](src/scene/vehicle/BodyWeather.ts)**分为附着的小水珠和流动的水迹。车身局部来流、惯性与重力驱动大水珠沿漆面和碳纤维向后拖出细线，暂停时冻结。迎风面和背风面湿润程度不同。轮载、轮速和各轮接触的松散地面分别决定带起多少污物。湿柏油只积累少量路污。雨水冲刷会逐渐淡化泥点，转晴后车身水膜逐步消退，重置赛车或换站会清除积累。
- **胎面挂水和车后水雾**随水膜、轮速、车速及接地载荷变化。[胎面](src/scene/vehicle/TyreView.ts)上的水滴跟随车轮转动。[轮胎甩水](src/scene/effects/TyreSmoke.ts)还受沟槽与磨损影响，较大的液滴较快回落，细雾沿尾流扩散。后轮排水还会被扩散器卷起，车速越高，尾流抬升越明显。中央与尾翼两侧的[雨灯](src/scene/vehicle/RainLight.ts)跟随底盘，红光随闪烁相位、雾量和观察角度变化。
- **雨线与湿地**根据相机和风的相对运动计算[雨线](src/scene/effects/Rain.ts)。风按时间累积位移。镜头附近每帧最多采样 16 个路面或路肩落点，雨滴触地后向下风侧溅起并受重力回落。空中雨线和近处溅水复用一次实例化绘制。[湿柏油](src/scene/environment/WetRoad.ts)按坡度、等效水膜和骨料起伏估算局部积水，露出的骨料保持粗糙，洼地可见雨滴涟漪和破碎的[倒影](src/scene/camera/WetOptics.ts)。积水图案固定在赛道坐标上，只影响画面。湿地关闭直道模式。

看台、维修楼和隧道沿相邻模块的[共同截面](src/scene/environment/BuildingStrip.ts)拼接，座席和门窗直接构成建筑表面。龙门架文字印在横梁正面，制动牌的印刷面随牌体一起倒伏和复位。外部镜头根据距离和高度调整近裁剪面，贴近车身时保留检视细节。[查看斯帕两个距离的修复前后对比](outputs/2026-12-30_06_赛道建筑抗闪烁/斯帕建筑对比.html)。

24 站共享[近景材质](src/scene/environment/TrackMaterials.ts)，保留各站原有的路肩配色、标牌内容和赛道边界。柏油、混凝土、护栏、路肩、标线、草地、砂石、维修区和标牌按材质分别处理受光、磨损与湿润。纹理按米铺设，沿用原有几何碰撞和轮胎接地数据。详见[材质来源和适用范围](docs/sources.md#赛道近景材质)。

**全赛历环境**　24 站共用斯帕的云影、曝光、天空反射、设施与树冠投影、看台及维修楼细节。各站按地形、场地类型和设施位置布置[近景植被](src/scene/environment/SpaWoodland.ts)。树冠图集只生成一次，天空反射按天气缓存，切站时释放旧站的遮蔽贴图。

[路面磨耗](src/scene/environment/SpaSurface.ts)沿柏油、标线与路肩连续分布。斯帕采用参考速度和走线，另外 23 站按弯道曲率估算制动与出弯加速区，并投影到模拟车手的走线上。关闭行车线仍能看到积胶。磨耗仅影响材质，车辆抓地、走线和碰撞边界保持原有逻辑。

**镜片与转播**　头盔镜片保留弧面边缘反光、擦痕和附着物。雨天头盔和车载镜头从当前画面提取局部亮源，按水珠厚度、表面斜率和撞击强度产生彩色散射。亮源图最大为 640 × 280，其他镜头和晴天跳过此步骤。[转播机位](src/scene/camera/Broadcast.ts)沿护栏与隧道布置，在长距离、坡顶与弯道间补充固定机位。转播时仅淡出视线附近的树片，保留原有树影。

[全赛道环境实测](outputs/2026-12-30_09_全赛道环境与雨天光学/全赛道环境实测.html)提供镜片同帧对照和 24 站转播截图。按约 20 米间隔检查了 6,258 处车身中心视线，未检测到树片遮挡。该抽样不覆盖每帧和其他设施。斯帕大雨头盔视角在 Apple M4 上以 1280 × 640 预热后短测 75 帧，平均动画回调间隔 16.66 毫秒，不含加载、切站与界面开销。

目前模拟单车行驶，缺少前车水雾造成的瞬时遮挡。水膜和光学参数采用实时渲染近似，详见[雨景参考](docs/sources.md#雨景与镜片)。

### 驾驶模式与动力回收

车手在同一套车辆模型上改变油门、刹车和电能分配。「极限」优先出弯加速，「稳健」降低目标速度、放缓加速并多保留电量。接近最大转向角的发卡弯会提前释放制动力，减少前轮卸载时的抱死风险。

开启「ERS 消耗」后，电机按实际后轴转速和扭矩计量。可用电量窗口为 4 MJ，每圈基础回收上限为 8.5 MJ，过线只重置本圈回收额度。后轮完全抱死时停止回收。关闭消耗时保持满电，仍遵守发车和车速功率限制。发车格起步首次达到 50 km/h 后允许助力，常规电功率上限为 350 kW，290 km/h 后递减，345 km/h 归零。规则参考 [FIA 2026 技术规则第 19 版 C5.2](https://www.fia.com/system/files/documents/fia_2026_f1_regulations_-_section_c_technical_-_iss_19_-_2026-06-25.pdf#page=65)。本模拟器在湿地和积水工况下分别把电机助力限制在常规值的 70% 和 50%，并保持主动翼关闭。这是低抓地调校，未模拟分站临时指令和超车特例。

内燃机按转速限制燃料能量流量，收油后增压逐步回落，再次给油时扭矩逐步恢复。八挡总传动比按公开转速、车速和模型后轮半径推算。具体样本、假设及复算方法见[标定依据](docs/sources.md)。

### 轮胎与圈速

开启「轮胎磨损」后，四个车轮按轮载、纵横向滑移和胎体变形独立升温与散热。未被电机回收的摩擦制动功有一小部分通过轮辋延迟传给轮胎。胎面直接响应滑移，胎体升温较慢并影响胎压。偏离工作压力会减少可用抓地力。悬停在对应轮胎读数上可查看胎体温度。过热会加快磨损，累积磨损会削弱制动、转向和牵引能力。切换配方相当于换上新胎，干胎及半雨胎初温为 70°C，全雨胎为 40°C。行驶中开启磨损会沿用当前胎温。关闭磨损会立即清除磨损和平斑，保持最佳胎温，仍可发生瞬时抱死和冒烟。

| 配方 | 最佳胎温 | 工作区间 | 相对峰值抓地力 | 基础磨损倍率 |
| --- | ---: | ---: | ---: | ---: |
| 红 · 软胎 | 96°C | 88–104°C | 100% | 1.00 |
| 黄 · 中性胎 | 100°C | 91–109°C | 98% | 0.73 |
| 白 · 硬胎 | 104°C | 94–114°C | 96% | 0.52 |
| 绿 · 半雨胎 | 76°C | 65–87°C | 91% | 1.14 |
| 蓝 · 全雨胎 | 57°C | 45–69°C | 80% | 1.36 |

以上为[模拟器调校参数](src/simulation/vehicle/TyreCompound.ts)，不代表厂商实测值。表中抓地力为无水膜、工作温度下的相对峰值。24 站按工况、配方、磨损开关和 ERS 消耗设置分别保存弯道策略和打滑记录。本次物理更新保留历史圈速，重新学习制动点和弯道策略。

### 空气动力学

空气流场与空力读数在首次进入及切换赛道时默认关闭。待发车时开启流场可查看 70 m/s 的静态风洞预览，车辆受力读数仍按实际车速计算。起步后烟流随车辆运动和姿态变化。前翼左右双襟翼组件同步降低迎角；尾翼两片活动翼绕后部共同横轴整体收平，打开主翼上方通道。翼间连接件保持刚性随动，鼻锥与尾翼壳体作动杆沿安装点伸缩，开闭过渡为 300 ms。路面沿用默认沥青材质，观察车底时自动淡出。

根据各站高程和气温估计空气密度。车手规划、悬挂和空力显示使用相对来流。横风通过车身侧向力产生横摆力矩，侧倾会改变底板左右间隙和吸力。迎风面积、侧投影中心与底板宽度分布由 [RB22 模型投影](vehicles/rb22/rig/aero-projections.json)提取。烟流采用近似速度场及部件边界约束，翼面 Cp 以公开 NACA 0012 压力测点为参考。

- **流场计算：** 车身与活动翼使用实模预烘焙的 25 mm 距离场，轮胎边界随轮轴更新；Web Worker 以最高 8 Hz 推演完整路径，避免实时遍历整车三角面。
- **连续显示：** 沿来流方向逐截面构造烟带，两侧边缘随中心线连续推进。宽度在狭窄处提前收束，绕过障碍后逐渐展开。烟流按平滑后的弧长与局部流速计算通过时间，GPU 同步插值路径、截面和浓度。加载时预热完整流线，开关复用常驻缓冲区并快速渐显，关闭后停止持续求解；高斯羽化与连续噪声浓度扩散形成柔和烟束。
- **贴体绕流：** 根据侧滑与横摆反推上游采样位置，由轮前压力梯度、转向和各轮转速驱动绕流及尾迹。侧箱附近按车壳截面斜率引导烟流，允许分离，外围保留自由来流。烟束按行程和局部混合强度扩散、衰减，扩散器出口按各自位置上洗和扩散。
- **车底约束：** 从模型生成下表面高度场，将车底纵向烟流限制在底板宽度及离地间隙内，沿中央木板两侧进入扩散器。底板采样补齐仅命中木板的断行，使用连续宽度边界，避免烟带逐顶点吸附栅格产生折痕。烟带采用错位入口、渐变宽度与连续浓度扩散，并随侧滑和车身横摆调整通道内的流向与流速。
- **空力读数：** 前后轴分力及占比、阻力、L/D、主动翼模式和底板中段相对来流速度探针。

### 遥测与交互

| 区域 | 内容 |
| --- | --- |
| 顶栏 | 赛道目录、分段式视角切换、飞驰圈数、播放／暂停与重置 |
| 底部 HUD | 赛道小地图、可独立收起的宽幅遥测、圆形车速表（左侧红色刹车、右侧绿色油门） |
| 五区底栏 | 轮胎管理、驾驶策略、空力与行车线、平台模式、圈速遥测 |
| 气动载荷 | 模式徽章、轴荷分配、阻力与效率标尺、流速及 Cp 色阶 |

遥测距离刻度使用独立 HTML 标尺，避免随波形缩放变形。窄屏下 HUD 分行排列，车载与头盔视角降低遥测透明度，控制栏独立预留画布空间。

[车尾镜头](src/scene/camera/ChaseMount.ts)的位置和瞄准点都随车辆姿态更新，手动旋转或缩放后保持相对车身的取景。发车格待发时略微抬高视线，起步后平滑收回。

T-Cam 保留原模型材质与涂装，车载镜头从当前模型提取位置并隐藏自身支架。头盔机位固定在随悬挂运动的座舱眼位，每帧同步读取底盘位置与朝向。视场角为垂直 70°，发车格待发时视线抬向灯架，起步后逐渐回到前方路面。头盔视野保留眉沿、脸颊衬垫和 Halo 遮挡。

行驶时，动态模糊根据相机位移、转动和景物深度计算，模拟曝光时间随车速逐渐增加。头盔与车载视角下，近处路面和两侧护栏的拖影更明显，座舱与仪表不叠加赛道运动拖影，雨天仍受镜片水膜影响。停车、暂停和切换机位时清除运动量。

常规视图在 ACES 色调映射后进行轻量色彩调整与镜头边缘衰减。车载镜头带轻微广角畸变，头盔模式将面罩近似为内外表面局部平行的薄片，模拟光线穿过面罩后的微小横移，保留上缘防眩和微弱天光反射。镜面擦拭细纹、浮尘和局部残留污痕随入射光变化，亮部在镜片上产生轻微散射。正前方的痕迹较淡，两侧更明显。两侧视野开放，仅在眉沿与脸颊处柔和遮挡。龙门架的五组双红灯使用遮光罩、弧面透镜与交错排列的 LED 灯珠。近处可见灯芯和反光杯，远处按像素覆盖范围合并灯珠亮度。

| 操作 | 头盔视角响应 |
| --- | --- |
| 按住鼠标左键拖动 | 平滑转头，机位保持在座舱眼位 |
| 松开鼠标 | 保持当前观察方向 |
| 双击画布 | 平滑回正 |
| 重新进入头盔视角／切换赛道 | 清除上次手动转头偏移 |

转头范围按当前座舱调校为左右约 55°、抬头 18°、低头 30°；侧转时收紧俯仰，总限位包含入弯自动转头。车型机位配置见 `vehicles/rb22/rig/cameras.json`，输入限位与阻尼见 `src/scene/camera/HelmetLook.ts`。

方向盘屏幕以 20 Hz 刷新遥测，顶部 ERS 电量条实时联动，原模型的静态 KERS 覆盖条已隐藏。下部五个旋钮使用哑光深色表面与独立紧凑刻度盘，保留功能标识及方向盘转动绑定；刻度纹理仅在加载时生成。

轮胎压到赛道外侧时，按铺装、草地、砂石或沙地的高度与抓地系数分别计算。碰到泡沫路牌时，路牌倒伏。撞到实体护墙等固定障碍，或四轮完全离开赛道、维修道及路肩后，车辆会短暂停顿并在前方中心线复位，保留电量、胎温与累计磨损，清除抱死平斑，随后平滑回到当前走线。本圈计时与分段均标为「无效圈」，不进入圈速榜；重新通过起终点后开始新的有效飞驰圈。走线贴合路面上方 3 cm，显示开关不改变驾驶决策。

斯帕计时圈单独检查白线。白线属于赛道，路肩可支撑轮胎。四轮接地范围都越过白线时，本圈作废。只要还有轮胎在路肩上，车辆就可以自行驶回。规则依据见 [FIA F1 运动规则 B 节](https://www.fia.com/system/files/documents/fia_2026_f1_regulations_-_section_b_sporting_-_iss_07_-_2026-06-25.pdf#page=12)。

<a id="技术架构"></a>
## 🛠️ 技术架构

| 层级 | 技术与职责 |
| --- | --- |
| 界面 | React 19、TypeScript、CSS、SVG；控制台、圆形仪表、遥测与状态图 |
| 三维 | Three.js、WebGL 2、GLSL；赛车装配、材质、镜头、烟流及压力着色 |
| 仿真 | TypeScript；以 1/240 s 固定步长推进车辆动力学 |
| 后台计算 | Web Workers；下一圈路线规划与气流路径求解 |
| 本地记录 | localStorage；逐弯成绩、侧滑位置与最近 60 圈计时历史 |
| 构建与数据 | Vite 7、Node.js、Python；模型处理、地形重建与参考数据生成 |

```mermaid
flowchart LR
    Track[赛道几何与参考数据] --> Plan[路线与速度规划]
    Memory[逐弯记录] --> Plan
    Plan --> Physics[四轮动力学 · 240 Hz]
    Physics --> Memory
    Physics --> Scene[赛车姿态与三维场景]
    Physics --> HUD[仪表与实时遥测]
    Physics --> Flow[流场 Worker]
    Flow --> GPU[烟带缓冲区与插值]
    GPU --> Scene
```

相邻弯段的走线策略连续过渡。后台线程预先计算下一圈路径和速度，开启行车线时一并生成贴地的显示网格。过线时复用已就绪的结果，轮胎磨损或弯道策略有变化时更新相应计算。跨圈驾驶学习只对持续失误施加速度限制，瞬间侧滑由实时车辆控制处理。

斯帕在同一组计时点比较预测和实跑表现。入弯速度相差至少 3 m/s 时，车手分开保存两种进弯条件的成绩，避免用出站后的慢速入弯评价连续飞驰圈。失误后缩小尝试幅度，连续三次干净通过后才重新考虑失败方案。本次整车物理更新会保留历史圈速，各站重新学习弯道策略和制动限速。

路线规划、车辆受力和可视化分别组织。`Cruise` 推进驾驶与计时，`Inspector` 管理场景和赛车装配，`CircuitSession` 统一拥有并释放赛道、走线和驾驶规划线程，`TrackSurface` 独立提供路面、路肩、维修区和近侧缓冲区的接地查询。由 `TrackBarriers` 按位置和车身朝向检查附近障碍物。`CruiseSnapshot` 经 `TelemetryStore` 推送给局部读数组件，外层界面只响应比赛阶段等离散变化。隐藏的行车线延迟更新网格，收起遥测后保留历史但停止绘制波形；规划线程只回传驾驶方案，不再生成主线程会重复构建的网格。流场关闭时隐藏绘制并停止常规求解，缓冲区保留供再次开启使用。

<a id="项目结构"></a>
## 📁 项目结构

赛道资料按站归集，车型资源按车归集。下列目录列出工程文件与本地模型核验产物；安装依赖、构建输出和本地历史提示词由 Git 忽略。

```text
F1Lab/
├── circuits/  # 24 站运行数据与本站来源
│   ├── austin/
│   │   ├── sources/
│   │   │   ├── annotations/
│   │   │   │   ├── coordinate-map-2026.json
│   │   │   │   ├── fia-map-index.json
│   │   │   │   ├── map.json
│   │   │   │   ├── source.json  # 年份、来源与文件校验值
│   │   │   │   └── timing-markers.json
│   │   │   ├── elevation/
│   │   │   │   ├── landscape.json
│   │   │   │   ├── dem-anchors.json
│   │   │   │   ├── source.json  # 年份、来源与文件校验值
│   │   │   │   └── terrain.json
│   │   │   ├── layout/
│   │   │   │   ├── trackside-osm.json
│   │   │   │   ├── road-control.json
│   │   │   │   ├── runoff-osm.json
│   │   │   │   ├── centerline.geojson
│   │   │   │   ├── fia-2026-circuit-map.pdf
│   │   │   │   ├── official-facts-2026.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   ├── pit-lane/
│   │   │   │   ├── fia-2026-competition-visa.pdf
│   │   │   │   ├── fia-2026-event-notes.pdf
│   │   │   │   ├── fia-pit-index.json
│   │   │   │   ├── pit-profile.json
│   │   │   │   ├── map.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   ├── sessions/
│   │   │   │   ├── 2026/
│   │   │   │   │   ├── car-data.json
│   │   │   │   │   ├── laps.json
│   │   │   │   │   ├── location.json
│   │   │   │   │   ├── pit.json
│   │   │   │   │   ├── reference-lap.json
│   │   │   │   │   └── session.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   └── source.json  # 年份、来源与文件校验值
│   │   └── circuit.json  # 本站唯一运行数据入口
│   ├── bahrain/
│   │   ├── sources/
│   │   │   ├── annotations/
│   │   │   │   ├── coordinate-map-2025.json
│   │   │   │   ├── fia-map-index.json
│   │   │   │   ├── map.json
│   │   │   │   ├── source.json  # 年份、来源与文件校验值
│   │   │   │   └── timing-markers.json
│   │   │   ├── elevation/
│   │   │   │   ├── landscape.json
│   │   │   │   ├── dem-anchors.json
│   │   │   │   ├── source.json  # 年份、来源与文件校验值
│   │   │   │   └── terrain.json
│   │   │   ├── layout/
│   │   │   │   ├── trackside-osm.json
│   │   │   │   ├── road-control.json
│   │   │   │   ├── runoff-osm.json
│   │   │   │   ├── centerline.geojson
│   │   │   │   ├── fia-2025-circuit-map-a3190afc.pdf
│   │   │   │   ├── fia-2025-circuit-map.pdf
│   │   │   │   ├── official-facts-2025.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   ├── pit-lane/
│   │   │   │   ├── fia-2025-event-notes-d2fc4a18.pdf
│   │   │   │   ├── fia-2025-event-notes.pdf
│   │   │   │   ├── fia-pit-index.json
│   │   │   │   ├── pit-profile.json
│   │   │   │   ├── map.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   ├── sessions/
│   │   │   │   ├── 2025/
│   │   │   │   │   ├── car-data.json
│   │   │   │   │   ├── laps.json
│   │   │   │   │   ├── location.json
│   │   │   │   │   ├── pit.json
│   │   │   │   │   ├── reference-lap.json
│   │   │   │   │   └── session.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   └── source.json  # 年份、来源与文件校验值
│   │   └── circuit.json  # 本站唯一运行数据入口
│   ├── baku/
│   │   ├── sources/
│   │   │   ├── annotations/
│   │   │   │   ├── coordinate-map-2026.json
│   │   │   │   ├── fia-map-index.json
│   │   │   │   ├── map.json
│   │   │   │   ├── source.json  # 年份、来源与文件校验值
│   │   │   │   └── timing-markers.json
│   │   │   ├── elevation/
│   │   │   │   ├── landscape.json
│   │   │   │   ├── dem-anchors.json
│   │   │   │   ├── source.json  # 年份、来源与文件校验值
│   │   │   │   └── terrain.json
│   │   │   ├── layout/
│   │   │   │   ├── trackside-osm.json
│   │   │   │   ├── road-control.json
│   │   │   │   ├── runoff-osm.json
│   │   │   │   ├── centerline.geojson
│   │   │   │   ├── fia-2026-circuit-map.pdf
│   │   │   │   ├── official-facts-2026.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   ├── pit-lane/
│   │   │   │   ├── fia-2026-event-notes.pdf
│   │   │   │   ├── fia-pit-index.json
│   │   │   │   ├── pit-profile.json
│   │   │   │   ├── map.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   ├── sessions/
│   │   │   │   ├── 2026/
│   │   │   │   │   ├── car-data.json
│   │   │   │   │   ├── laps.json
│   │   │   │   │   ├── location.json
│   │   │   │   │   ├── pit.json
│   │   │   │   │   ├── reference-lap.json
│   │   │   │   │   └── session.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   └── source.json  # 年份、来源与文件校验值
│   │   └── circuit.json  # 本站唯一运行数据入口
│   ├── barcelona/
│   │   ├── sources/
│   │   │   ├── annotations/
│   │   │   │   ├── coordinate-map-2026.json
│   │   │   │   ├── fia-map-index.json
│   │   │   │   ├── map.json
│   │   │   │   ├── source.json  # 年份、来源与文件校验值
│   │   │   │   └── timing-markers.json
│   │   │   ├── elevation/
│   │   │   │   ├── landscape.json
│   │   │   │   ├── dem-anchors.json
│   │   │   │   ├── source.json  # 年份、来源与文件校验值
│   │   │   │   └── terrain.json
│   │   │   ├── layout/
│   │   │   │   ├── trackside-osm.json
│   │   │   │   ├── road-control.json
│   │   │   │   ├── runoff-osm.json
│   │   │   │   ├── centerline.geojson
│   │   │   │   ├── fia-2026-circuit-map.pdf
│   │   │   │   ├── official-facts-2026.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   ├── pit-lane/
│   │   │   │   ├── fia-2026-competition-visa.pdf
│   │   │   │   ├── fia-2026-event-notes.pdf
│   │   │   │   ├── fia-pit-index.json
│   │   │   │   ├── pit-profile.json
│   │   │   │   ├── map.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   ├── sessions/
│   │   │   │   ├── 2026/
│   │   │   │   │   ├── car-data.json
│   │   │   │   │   ├── laps.json
│   │   │   │   │   ├── location.json
│   │   │   │   │   ├── pit.json
│   │   │   │   │   ├── reference-lap.json
│   │   │   │   │   └── session.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   └── source.json  # 年份、来源与文件校验值
│   │   └── circuit.json  # 本站唯一运行数据入口
│   ├── budapest/
│   │   ├── sources/
│   │   │   ├── annotations/
│   │   │   │   ├── coordinate-map-2026.json
│   │   │   │   ├── fia-map-index.json
│   │   │   │   ├── map.json
│   │   │   │   ├── source.json  # 年份、来源与文件校验值
│   │   │   │   └── timing-markers.json
│   │   │   ├── elevation/
│   │   │   │   ├── landscape.json
│   │   │   │   ├── dem-anchors.json
│   │   │   │   ├── source.json  # 年份、来源与文件校验值
│   │   │   │   └── terrain.json
│   │   │   ├── layout/
│   │   │   │   ├── trackside-osm.json
│   │   │   │   ├── road-control.json
│   │   │   │   ├── runoff-osm.json
│   │   │   │   ├── centerline.geojson
│   │   │   │   ├── fia-2026-circuit-map.pdf
│   │   │   │   ├── official-facts-2026.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   ├── pit-lane/
│   │   │   │   ├── fia-2026-competition-visa.pdf
│   │   │   │   ├── fia-2026-event-notes.pdf
│   │   │   │   ├── fia-pit-index.json
│   │   │   │   ├── pit-profile.json
│   │   │   │   ├── map.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   ├── sessions/
│   │   │   │   ├── 2026/
│   │   │   │   │   ├── car-data.json
│   │   │   │   │   ├── laps.json
│   │   │   │   │   ├── location.json
│   │   │   │   │   ├── pit.json
│   │   │   │   │   ├── reference-lap.json
│   │   │   │   │   └── session.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   └── source.json  # 年份、来源与文件校验值
│   │   └── circuit.json  # 本站唯一运行数据入口
│   ├── jeddah/
│   │   ├── sources/
│   │   │   ├── annotations/
│   │   │   │   ├── coordinate-map-2026.json
│   │   │   │   ├── fia-map-index.json
│   │   │   │   ├── map.json
│   │   │   │   ├── source.json  # 年份、来源与文件校验值
│   │   │   │   └── timing-markers.json
│   │   │   ├── elevation/
│   │   │   │   ├── landscape.json
│   │   │   │   ├── dem-anchors.json
│   │   │   │   ├── source.json  # 年份、来源与文件校验值
│   │   │   │   └── terrain.json
│   │   │   ├── layout/
│   │   │   │   ├── trackside-osm.json
│   │   │   │   ├── road-control.json
│   │   │   │   ├── runoff-osm.json
│   │   │   │   ├── centerline.geojson
│   │   │   │   ├── fia-2025-circuit-map.pdf
│   │   │   │   ├── official-facts-2025.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   ├── pit-lane/
│   │   │   │   ├── fia-2025-event-notes-v2.pdf
│   │   │   │   ├── fia-pit-index.json
│   │   │   │   ├── pit-profile.json
│   │   │   │   ├── map.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   ├── sessions/
│   │   │   │   ├── 2025/
│   │   │   │   │   ├── car-data.json
│   │   │   │   │   ├── laps.json
│   │   │   │   │   ├── location.json
│   │   │   │   │   ├── pit.json
│   │   │   │   │   ├── reference-lap.json
│   │   │   │   │   └── session.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   └── source.json  # 年份、来源与文件校验值
│   │   └── circuit.json  # 本站唯一运行数据入口
│   ├── las-vegas/
│   │   ├── sources/
│   │   │   ├── annotations/
│   │   │   │   ├── coordinate-map-2026.json
│   │   │   │   ├── fia-map-index.json
│   │   │   │   ├── map.json
│   │   │   │   ├── source.json  # 年份、来源与文件校验值
│   │   │   │   ├── station-overrides.json
│   │   │   │   └── timing-markers.json
│   │   │   ├── elevation/
│   │   │   │   ├── landscape.json
│   │   │   │   ├── dem-anchors.json
│   │   │   │   ├── source.json  # 年份、来源与文件校验值
│   │   │   │   └── terrain.json
│   │   │   ├── layout/
│   │   │   │   ├── trackside-osm.json
│   │   │   │   ├── road-control.json
│   │   │   │   ├── runoff-osm.json
│   │   │   │   ├── centerline.geojson
│   │   │   │   ├── fia-2026-circuit-map.pdf
│   │   │   │   ├── official-facts-2026.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   ├── pit-lane/
│   │   │   │   ├── fia-2026-competition-visa.pdf
│   │   │   │   ├── fia-2026-event-notes.pdf
│   │   │   │   ├── fia-pit-index.json
│   │   │   │   ├── pit-profile.json
│   │   │   │   ├── map.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   ├── sessions/
│   │   │   │   ├── 2026/
│   │   │   │   │   ├── car-data.json
│   │   │   │   │   ├── laps.json
│   │   │   │   │   ├── location.json
│   │   │   │   │   ├── pit.json
│   │   │   │   │   ├── reference-lap.json
│   │   │   │   │   └── session.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   └── source.json  # 年份、来源与文件校验值
│   │   └── circuit.json  # 本站唯一运行数据入口
│   ├── lusail/
│   │   ├── sources/
│   │   │   ├── annotations/
│   │   │   │   ├── coordinate-map-2026.json
│   │   │   │   ├── fia-map-index.json
│   │   │   │   ├── map.json
│   │   │   │   ├── source.json  # 年份、来源与文件校验值
│   │   │   │   └── timing-markers.json
│   │   │   ├── elevation/
│   │   │   │   ├── landscape.json
│   │   │   │   ├── dem-anchors.json
│   │   │   │   ├── source.json  # 年份、来源与文件校验值
│   │   │   │   └── terrain.json
│   │   │   ├── layout/
│   │   │   │   ├── trackside-osm.json
│   │   │   │   ├── road-control.json
│   │   │   │   ├── runoff-osm.json
│   │   │   │   ├── centerline.geojson
│   │   │   │   ├── fia-2026-circuit-map.pdf
│   │   │   │   ├── official-facts-2026.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   ├── pit-lane/
│   │   │   │   ├── fia-2026-competition-visa.pdf
│   │   │   │   ├── fia-2026-event-notes.pdf
│   │   │   │   ├── fia-pit-index.json
│   │   │   │   ├── pit-profile.json
│   │   │   │   ├── map.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   ├── sessions/
│   │   │   │   ├── 2026/
│   │   │   │   │   ├── car-data.json
│   │   │   │   │   ├── laps.json
│   │   │   │   │   ├── location.json
│   │   │   │   │   ├── pit.json
│   │   │   │   │   ├── reference-lap.json
│   │   │   │   │   └── session.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   └── source.json  # 年份、来源与文件校验值
│   │   └── circuit.json  # 本站唯一运行数据入口
│   ├── madrid/
│   │   ├── sources/
│   │   │   ├── annotations/
│   │   │   │   ├── fia-map-index.json
│   │   │   │   ├── map.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   ├── elevation/
│   │   │   │   ├── landscape.json
│   │   │   │   ├── dem-anchors.json
│   │   │   │   ├── source.json  # 年份、来源与文件校验值
│   │   │   │   └── terrain.json
│   │   │   ├── layout/
│   │   │   │   ├── trackside-osm.json
│   │   │   │   ├── road-control.json
│   │   │   │   ├── runoff-osm.json
│   │   │   │   ├── centerline.geojson
│   │   │   │   ├── fia-2026-circuit-map.pdf
│   │   │   │   ├── official-facts-2026.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   ├── pit-lane/
│   │   │   │   ├── fia-2026-competition-visa.pdf
│   │   │   │   ├── fia-2026-event-notes.pdf
│   │   │   │   ├── fia-pit-index.json
│   │   │   │   ├── pit-profile.json
│   │   │   │   ├── map.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   ├── sessions/
│   │   │   │   ├── 2026/
│   │   │   │   │   ├── car-data.json
│   │   │   │   │   ├── laps.json
│   │   │   │   │   ├── location.json
│   │   │   │   │   ├── pit.json
│   │   │   │   │   ├── reference-lap.json
│   │   │   │   │   └── session.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   └── source.json  # 年份、来源与文件校验值
│   │   └── circuit.json  # 本站唯一运行数据入口
│   ├── melbourne/
│   │   ├── sources/
│   │   │   ├── annotations/
│   │   │   │   ├── coordinate-map-2026.json
│   │   │   │   ├── fia-map-index.json
│   │   │   │   ├── map.json
│   │   │   │   ├── source.json  # 年份、来源与文件校验值
│   │   │   │   └── timing-markers.json
│   │   │   ├── elevation/
│   │   │   │   ├── landscape.json
│   │   │   │   ├── dem-anchors.json
│   │   │   │   ├── source.json  # 年份、来源与文件校验值
│   │   │   │   └── terrain.json
│   │   │   ├── layout/
│   │   │   │   ├── trackside-osm.json
│   │   │   │   ├── road-control.json
│   │   │   │   ├── runoff-osm.json
│   │   │   │   ├── centerline.geojson
│   │   │   │   ├── fia-2026-circuit-map.pdf
│   │   │   │   ├── official-facts-2026.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   ├── pit-lane/
│   │   │   │   ├── fia-2026-competition-visa.pdf
│   │   │   │   ├── fia-2026-event-notes.pdf
│   │   │   │   ├── fia-pit-index.json
│   │   │   │   ├── pit-profile.json
│   │   │   │   ├── map.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   ├── sessions/
│   │   │   │   ├── 2026/
│   │   │   │   │   ├── car-data.json
│   │   │   │   │   ├── laps.json
│   │   │   │   │   ├── location.json
│   │   │   │   │   ├── pit.json
│   │   │   │   │   ├── reference-lap.json
│   │   │   │   │   └── session.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   └── source.json  # 年份、来源与文件校验值
│   │   └── circuit.json  # 本站唯一运行数据入口
│   ├── mexico-city/
│   │   ├── sources/
│   │   │   ├── annotations/
│   │   │   │   ├── coordinate-map-2026.json
│   │   │   │   ├── fia-map-index.json
│   │   │   │   ├── map.json
│   │   │   │   ├── source.json  # 年份、来源与文件校验值
│   │   │   │   └── timing-markers.json
│   │   │   ├── elevation/
│   │   │   │   ├── landscape.json
│   │   │   │   ├── dem-anchors.json
│   │   │   │   ├── source.json  # 年份、来源与文件校验值
│   │   │   │   └── terrain.json
│   │   │   ├── layout/
│   │   │   │   ├── trackside-osm.json
│   │   │   │   ├── road-control.json
│   │   │   │   ├── runoff-osm.json
│   │   │   │   ├── centerline.geojson
│   │   │   │   ├── fia-2026-circuit-map.pdf
│   │   │   │   ├── official-facts-2026.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   ├── pit-lane/
│   │   │   │   ├── fia-2026-competition-visa.pdf
│   │   │   │   ├── fia-2026-event-notes.pdf
│   │   │   │   ├── fia-pit-index.json
│   │   │   │   ├── pit-profile.json
│   │   │   │   ├── map.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   ├── sessions/
│   │   │   │   ├── 2026/
│   │   │   │   │   ├── car-data.json
│   │   │   │   │   ├── laps.json
│   │   │   │   │   ├── location.json
│   │   │   │   │   ├── pit.json
│   │   │   │   │   ├── reference-lap.json
│   │   │   │   │   └── session.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   └── source.json  # 年份、来源与文件校验值
│   │   └── circuit.json  # 本站唯一运行数据入口
│   ├── miami/
│   │   ├── sources/
│   │   │   ├── annotations/
│   │   │   │   ├── coordinate-map-2026.json
│   │   │   │   ├── fia-map-index.json
│   │   │   │   ├── map.json
│   │   │   │   ├── source.json  # 年份、来源与文件校验值
│   │   │   │   ├── station-overrides.json
│   │   │   │   └── timing-markers.json
│   │   │   ├── elevation/
│   │   │   │   ├── landscape.json
│   │   │   │   ├── dem-anchors.json
│   │   │   │   ├── source.json  # 年份、来源与文件校验值
│   │   │   │   └── terrain.json
│   │   │   ├── layout/
│   │   │   │   ├── trackside-osm.json
│   │   │   │   ├── road-control.json
│   │   │   │   ├── runoff-osm.json
│   │   │   │   ├── centerline.geojson
│   │   │   │   ├── fia-2026-circuit-map.pdf
│   │   │   │   ├── official-facts-2026.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   ├── pit-lane/
│   │   │   │   ├── fia-2026-competition-visa.pdf
│   │   │   │   ├── fia-pit-index.json
│   │   │   │   ├── pit-profile.json
│   │   │   │   ├── map.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   ├── sessions/
│   │   │   │   ├── 2026/
│   │   │   │   │   ├── car-data.json
│   │   │   │   │   ├── laps.json
│   │   │   │   │   ├── location.json
│   │   │   │   │   ├── pit.json
│   │   │   │   │   ├── reference-lap.json
│   │   │   │   │   └── session.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   └── source.json  # 年份、来源与文件校验值
│   │   └── circuit.json  # 本站唯一运行数据入口
│   ├── monaco/
│   │   ├── sources/
│   │   │   ├── annotations/
│   │   │   │   ├── coordinate-map-2026.json
│   │   │   │   ├── fia-map-index.json
│   │   │   │   ├── map.json
│   │   │   │   ├── source.json  # 年份、来源与文件校验值
│   │   │   │   └── timing-markers.json
│   │   │   ├── elevation/
│   │   │   │   ├── landscape.json
│   │   │   │   ├── dem-anchors.json
│   │   │   │   ├── source.json  # 年份、来源与文件校验值
│   │   │   │   └── terrain.json
│   │   │   ├── layout/
│   │   │   │   ├── trackside-osm.json
│   │   │   │   ├── road-control.json
│   │   │   │   ├── runoff-osm.json
│   │   │   │   ├── centerline.geojson
│   │   │   │   ├── fia-2026-circuit-map.pdf
│   │   │   │   ├── official-facts-2026.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   ├── pit-lane/
│   │   │   │   ├── fia-2026-competition-visa.pdf
│   │   │   │   ├── fia-2026-event-notes.pdf
│   │   │   │   ├── fia-pit-index.json
│   │   │   │   ├── pit-profile.json
│   │   │   │   ├── map.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   ├── sessions/
│   │   │   │   ├── 2025/
│   │   │   │   │   ├── car-data.json
│   │   │   │   │   ├── location.json
│   │   │   │   │   ├── reference-lap.json
│   │   │   │   │   └── session.json
│   │   │   │   ├── 2026/
│   │   │   │   │   ├── car-data.json
│   │   │   │   │   ├── laps.json
│   │   │   │   │   ├── pit.json
│   │   │   │   │   ├── reference-lap.json
│   │   │   │   │   └── session.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   └── source.json  # 年份、来源与文件校验值
│   │   └── circuit.json  # 本站唯一运行数据入口
│   ├── montreal/
│   │   ├── sources/
│   │   │   ├── annotations/
│   │   │   │   ├── coordinate-map-2026.json
│   │   │   │   ├── fia-map-index.json
│   │   │   │   ├── map.json
│   │   │   │   ├── source.json  # 年份、来源与文件校验值
│   │   │   │   └── timing-markers.json
│   │   │   ├── elevation/
│   │   │   │   ├── landscape.json
│   │   │   │   ├── dem-anchors.json
│   │   │   │   ├── source.json  # 年份、来源与文件校验值
│   │   │   │   └── terrain.json
│   │   │   ├── layout/
│   │   │   │   ├── trackside-osm.json
│   │   │   │   ├── road-control.json
│   │   │   │   ├── runoff-osm.json
│   │   │   │   ├── centerline.geojson
│   │   │   │   ├── fia-2026-circuit-map-f540565b.pdf
│   │   │   │   ├── fia-2026-circuit-map.pdf
│   │   │   │   ├── official-facts-2026.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   ├── pit-lane/
│   │   │   │   ├── fia-2026-competition-visa.pdf
│   │   │   │   ├── fia-2026-event-notes.pdf
│   │   │   │   ├── fia-pit-index.json
│   │   │   │   ├── pit-profile.json
│   │   │   │   ├── map.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   ├── sessions/
│   │   │   │   ├── 2026/
│   │   │   │   │   ├── car-data.json
│   │   │   │   │   ├── laps.json
│   │   │   │   │   ├── location.json
│   │   │   │   │   ├── pit.json
│   │   │   │   │   ├── reference-lap.json
│   │   │   │   │   └── session.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   └── source.json  # 年份、来源与文件校验值
│   │   └── circuit.json  # 本站唯一运行数据入口
│   ├── monza/
│   │   ├── sources/
│   │   │   ├── annotations/
│   │   │   │   ├── coordinate-map-2026.json
│   │   │   │   ├── fia-map-index.json
│   │   │   │   ├── map.json
│   │   │   │   ├── source.json  # 年份、来源与文件校验值
│   │   │   │   ├── station-overrides.json
│   │   │   │   └── timing-markers.json
│   │   │   ├── elevation/
│   │   │   │   ├── landscape.json
│   │   │   │   ├── dem-anchors.json
│   │   │   │   ├── source.json  # 年份、来源与文件校验值
│   │   │   │   └── terrain.json
│   │   │   ├── layout/
│   │   │   │   ├── trackside-osm.json
│   │   │   │   ├── road-control.json
│   │   │   │   ├── runoff-osm.json
│   │   │   │   ├── centerline.geojson
│   │   │   │   ├── fia-2026-circuit-map.pdf
│   │   │   │   ├── official-facts-2026.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   ├── pit-lane/
│   │   │   │   ├── fia-2026-competition-visa.pdf
│   │   │   │   ├── fia-2026-event-notes.pdf
│   │   │   │   ├── fia-pit-index.json
│   │   │   │   ├── pit-profile.json
│   │   │   │   ├── map.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   ├── sessions/
│   │   │   │   ├── 2026/
│   │   │   │   │   ├── car-data.json
│   │   │   │   │   ├── laps.json
│   │   │   │   │   ├── location.json
│   │   │   │   │   ├── pit.json
│   │   │   │   │   ├── reference-lap.json
│   │   │   │   │   └── session.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   └── source.json  # 年份、来源与文件校验值
│   │   └── circuit.json  # 本站唯一运行数据入口
│   ├── sao-paulo/
│   │   ├── sources/
│   │   │   ├── annotations/
│   │   │   │   ├── coordinate-map-2026.json
│   │   │   │   ├── fia-map-index.json
│   │   │   │   ├── map.json
│   │   │   │   ├── source.json  # 年份、来源与文件校验值
│   │   │   │   ├── station-overrides.json
│   │   │   │   └── timing-markers.json
│   │   │   ├── elevation/
│   │   │   │   ├── landscape.json
│   │   │   │   ├── dem-anchors.json
│   │   │   │   ├── source.json  # 年份、来源与文件校验值
│   │   │   │   └── terrain.json
│   │   │   ├── layout/
│   │   │   │   ├── trackside-osm.json
│   │   │   │   ├── road-control.json
│   │   │   │   ├── runoff-osm.json
│   │   │   │   ├── centerline.geojson
│   │   │   │   ├── fia-2026-circuit-map.pdf
│   │   │   │   ├── official-facts-2026.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   ├── pit-lane/
│   │   │   │   ├── fia-2026-competition-visa.pdf
│   │   │   │   ├── fia-2026-event-notes.pdf
│   │   │   │   ├── fia-pit-index.json
│   │   │   │   ├── pit-profile.json
│   │   │   │   ├── map.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   ├── sessions/
│   │   │   │   ├── 2026/
│   │   │   │   │   ├── car-data.json
│   │   │   │   │   ├── laps.json
│   │   │   │   │   ├── location.json
│   │   │   │   │   ├── pit.json
│   │   │   │   │   ├── reference-lap.json
│   │   │   │   │   └── session.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   └── source.json  # 年份、来源与文件校验值
│   │   └── circuit.json  # 本站唯一运行数据入口
│   ├── shanghai/
│   │   ├── sources/
│   │   │   ├── annotations/
│   │   │   │   ├── coordinate-map-2026.json
│   │   │   │   ├── fia-map-index.json
│   │   │   │   ├── map.json
│   │   │   │   ├── source.json  # 年份、来源与文件校验值
│   │   │   │   └── timing-markers.json
│   │   │   ├── elevation/
│   │   │   │   ├── landscape.json
│   │   │   │   ├── dem-anchors.json
│   │   │   │   ├── source.json  # 年份、来源与文件校验值
│   │   │   │   └── terrain.json
│   │   │   ├── layout/
│   │   │   │   ├── trackside-osm.json
│   │   │   │   ├── road-control.json
│   │   │   │   ├── runoff-osm.json
│   │   │   │   ├── centerline.geojson
│   │   │   │   ├── fia-2026-circuit-map.pdf
│   │   │   │   ├── official-facts-2026.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   ├── pit-lane/
│   │   │   │   ├── fia-2026-competition-visa.pdf
│   │   │   │   ├── fia-pit-index.json
│   │   │   │   ├── pit-profile.json
│   │   │   │   ├── map.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   ├── sessions/
│   │   │   │   ├── 2026/
│   │   │   │   │   ├── car-data.json
│   │   │   │   │   ├── laps.json
│   │   │   │   │   ├── location.json
│   │   │   │   │   ├── pit.json
│   │   │   │   │   ├── reference-lap.json
│   │   │   │   │   └── session.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   └── source.json  # 年份、来源与文件校验值
│   │   └── circuit.json  # 本站唯一运行数据入口
│   ├── silverstone/
│   │   ├── sources/
│   │   │   ├── annotations/
│   │   │   │   ├── coordinate-map-2026.json
│   │   │   │   ├── fia-map-index.json
│   │   │   │   ├── map.json
│   │   │   │   ├── source.json  # 年份、来源与文件校验值
│   │   │   │   └── timing-markers.json
│   │   │   ├── elevation/
│   │   │   │   ├── landscape.json
│   │   │   │   ├── dem-anchors.json
│   │   │   │   ├── source.json  # 年份、来源与文件校验值
│   │   │   │   └── terrain.json
│   │   │   ├── layout/
│   │   │   │   ├── trackside-osm.json
│   │   │   │   ├── road-control.json
│   │   │   │   ├── runoff-osm.json
│   │   │   │   ├── centerline.geojson
│   │   │   │   ├── fia-2026-circuit-map.pdf
│   │   │   │   ├── official-facts-2026.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   ├── pit-lane/
│   │   │   │   ├── fia-2026-competition-visa.pdf
│   │   │   │   ├── fia-2026-event-notes.pdf
│   │   │   │   ├── fia-pit-index.json
│   │   │   │   ├── pit-profile.json
│   │   │   │   ├── map.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   ├── sessions/
│   │   │   │   ├── 2026/
│   │   │   │   │   ├── car-data.json
│   │   │   │   │   ├── laps.json
│   │   │   │   │   ├── location.json
│   │   │   │   │   ├── pit.json
│   │   │   │   │   ├── reference-lap.json
│   │   │   │   │   └── session.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   └── source.json  # 年份、来源与文件校验值
│   │   └── circuit.json  # 本站唯一运行数据入口
│   ├── singapore/
│   │   ├── sources/
│   │   │   ├── annotations/
│   │   │   │   ├── coordinate-map-2026.json
│   │   │   │   ├── fia-map-index.json
│   │   │   │   ├── map.json
│   │   │   │   ├── source.json  # 年份、来源与文件校验值
│   │   │   │   └── timing-markers.json
│   │   │   ├── elevation/
│   │   │   │   ├── landscape.json
│   │   │   │   ├── dem-anchors.json
│   │   │   │   ├── source.json  # 年份、来源与文件校验值
│   │   │   │   └── terrain.json
│   │   │   ├── layout/
│   │   │   │   ├── trackside-osm.json
│   │   │   │   ├── road-control.json
│   │   │   │   ├── runoff-osm.json
│   │   │   │   ├── centerline.geojson
│   │   │   │   ├── fia-2026-circuit-map.pdf
│   │   │   │   ├── official-facts-2026.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   ├── pit-lane/
│   │   │   │   ├── fia-2026-competition-visa.pdf
│   │   │   │   ├── fia-2026-event-notes.pdf
│   │   │   │   ├── fia-pit-index.json
│   │   │   │   ├── pit-profile.json
│   │   │   │   ├── map.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   ├── sessions/
│   │   │   │   ├── 2026/
│   │   │   │   │   ├── car-data.json
│   │   │   │   │   ├── laps.json
│   │   │   │   │   ├── location.json
│   │   │   │   │   ├── pit.json
│   │   │   │   │   ├── reference-lap.json
│   │   │   │   │   └── session.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   └── source.json  # 年份、来源与文件校验值
│   │   └── circuit.json  # 本站唯一运行数据入口
│   ├── spa/
│   │   ├── sources/
│   │   │   ├── annotations/
│   │   │   │   ├── coordinate-map-2026.json
│   │   │   │   ├── fia-map-index.json
│   │   │   │   ├── source.json  # 年份、来源与文件校验值
│   │   │   │   └── timing-markers.json
│   │   │   ├── elevation/
│   │   │   │   ├── FIA-2026-Spa-zones.pdf
│   │   │   │   ├── Spa官方地图_2026.pdf
│   │   │   │   ├── elevation-anchors.json
│   │   │   │   ├── eudem25m.json
│   │   │   │   ├── raidillon-profile.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   ├── layout/
│   │   │   │   ├── LICENSE-layout.md
│   │   │   │   ├── be-1925.geojson
│   │   │   │   ├── road-control.json
│   │   │   │   ├── runoff-osm.json
│   │   │   │   ├── centerline.geojson
│   │   │   │   ├── fia-2026-circuit-map.pdf
│   │   │   │   ├── official-facts-2026.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   ├── pit-lane/
│   │   │   │   ├── fia-2026-competition-visa.pdf
│   │   │   │   ├── fia-2026-event-notes.pdf
│   │   │   │   ├── fia-pit-index.json
│   │   │   │   ├── pit-profile.json
│   │   │   │   ├── osm-way.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   ├── sessions/
│   │   │   │   ├── 2026/
│   │   │   │   │   ├── car-data.json
│   │   │   │   │   ├── laps.json
│   │   │   │   │   ├── location.json
│   │   │   │   │   ├── pit.json
│   │   │   │   │   ├── reference-lap.json
│   │   │   │   │   └── session.json
│   │   │   │   ├── flying/
│   │   │   │   │   ├── car_data.json
│   │   │   │   │   ├── laps.json
│   │   │   │   │   └── location.json
│   │   │   │   ├── race-pace/
│   │   │   │   │   ├── benchmark.json
│   │   │   │   │   ├── laps.json
│   │   │   │   │   ├── pit.json
│   │   │   │   │   └── race_control.json
│   │   │   │   ├── telemetry/
│   │   │   │   │   ├── car_data.json
│   │   │   │   │   ├── lap.json
│   │   │   │   │   ├── location.json
│   │   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   └── source.json  # 年份、来源与文件校验值
│   │   └── circuit.json  # 本站唯一运行数据入口
│   ├── spielberg/
│   │   ├── sources/
│   │   │   ├── annotations/
│   │   │   │   ├── coordinate-map-2026.json
│   │   │   │   ├── fia-map-index.json
│   │   │   │   ├── map.json
│   │   │   │   ├── source.json  # 年份、来源与文件校验值
│   │   │   │   └── timing-markers.json
│   │   │   ├── elevation/
│   │   │   │   ├── landscape.json
│   │   │   │   ├── dem-anchors.json
│   │   │   │   ├── source.json  # 年份、来源与文件校验值
│   │   │   │   └── terrain.json
│   │   │   ├── layout/
│   │   │   │   ├── trackside-osm.json
│   │   │   │   ├── road-control.json
│   │   │   │   ├── runoff-osm.json
│   │   │   │   ├── centerline.geojson
│   │   │   │   ├── fia-2026-circuit-map.pdf
│   │   │   │   ├── official-facts-2026.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   ├── pit-lane/
│   │   │   │   ├── fia-2026-competition-visa.pdf
│   │   │   │   ├── fia-2026-event-notes.pdf
│   │   │   │   ├── fia-pit-index.json
│   │   │   │   ├── pit-profile.json
│   │   │   │   ├── map.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   ├── sessions/
│   │   │   │   ├── 2026/
│   │   │   │   │   ├── car-data.json
│   │   │   │   │   ├── laps.json
│   │   │   │   │   ├── location.json
│   │   │   │   │   ├── pit.json
│   │   │   │   │   ├── reference-lap.json
│   │   │   │   │   └── session.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   └── source.json  # 年份、来源与文件校验值
│   │   └── circuit.json  # 本站唯一运行数据入口
│   ├── suzuka/
│   │   ├── sources/
│   │   │   ├── annotations/
│   │   │   │   ├── coordinate-map-2026.json
│   │   │   │   ├── fia-map-index.json
│   │   │   │   ├── map.json
│   │   │   │   ├── source.json  # 年份、来源与文件校验值
│   │   │   │   ├── station-overrides.json
│   │   │   │   └── timing-markers.json
│   │   │   ├── elevation/
│   │   │   │   ├── landscape.json
│   │   │   │   ├── dem-anchors.json
│   │   │   │   ├── source.json  # 年份、来源与文件校验值
│   │   │   │   └── terrain.json
│   │   │   ├── layout/
│   │   │   │   ├── trackside-osm.json
│   │   │   │   ├── road-control.json
│   │   │   │   ├── runoff-osm.json
│   │   │   │   ├── centerline.geojson
│   │   │   │   ├── fia-2026-circuit-map.pdf
│   │   │   │   ├── official-facts-2026.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   ├── pit-lane/
│   │   │   │   ├── fia-2026-event-notes-v2.pdf
│   │   │   │   ├── fia-pit-index.json
│   │   │   │   ├── pit-profile.json
│   │   │   │   ├── map.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   ├── sessions/
│   │   │   │   ├── 2026/
│   │   │   │   │   ├── car-data.json
│   │   │   │   │   ├── laps.json
│   │   │   │   │   ├── location.json
│   │   │   │   │   ├── pit.json
│   │   │   │   │   ├── reference-lap.json
│   │   │   │   │   └── session.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   └── source.json  # 年份、来源与文件校验值
│   │   └── circuit.json  # 本站唯一运行数据入口
│   ├── yas-marina/
│   │   ├── sources/
│   │   │   ├── annotations/
│   │   │   │   ├── coordinate-map-2026.json
│   │   │   │   ├── fia-map-index.json
│   │   │   │   ├── map.json
│   │   │   │   ├── source.json  # 年份、来源与文件校验值
│   │   │   │   └── timing-markers.json
│   │   │   ├── elevation/
│   │   │   │   ├── landscape.json
│   │   │   │   ├── dem-anchors.json
│   │   │   │   ├── source.json  # 年份、来源与文件校验值
│   │   │   │   └── terrain.json
│   │   │   ├── layout/
│   │   │   │   ├── trackside-osm.json
│   │   │   │   ├── road-control.json
│   │   │   │   ├── runoff-osm.json
│   │   │   │   ├── centerline.geojson
│   │   │   │   ├── fia-2025-circuit-map.pdf
│   │   │   │   ├── official-facts-2026.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   ├── pit-lane/
│   │   │   │   ├── fia-pit-index.json
│   │   │   │   ├── pit-profile.json
│   │   │   │   ├── map.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   ├── sessions/
│   │   │   │   ├── 2025/
│   │   │   │   │   ├── car-data.json
│   │   │   │   │   ├── laps.json
│   │   │   │   │   ├── location.json
│   │   │   │   │   ├── pit.json
│   │   │   │   │   ├── reference-lap.json
│   │   │   │   │   └── session.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   └── source.json  # 年份、来源与文件校验值
│   │   └── circuit.json  # 本站唯一运行数据入口
│   ├── zandvoort/
│   │   ├── sources/
│   │   │   ├── annotations/
│   │   │   │   ├── coordinate-map-2026.json
│   │   │   │   ├── fia-map-index.json
│   │   │   │   ├── map.json
│   │   │   │   ├── source.json  # 年份、来源与文件校验值
│   │   │   │   └── timing-markers.json
│   │   │   ├── elevation/
│   │   │   │   ├── landscape.json
│   │   │   │   ├── dem-anchors.json
│   │   │   │   ├── source.json  # 年份、来源与文件校验值
│   │   │   │   └── terrain.json
│   │   │   ├── layout/
│   │   │   │   ├── trackside-osm.json
│   │   │   │   ├── road-control.json
│   │   │   │   ├── runoff-osm.json
│   │   │   │   ├── centerline.geojson
│   │   │   │   ├── fia-2026-circuit-map.pdf
│   │   │   │   ├── official-facts-2026.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   ├── pit-lane/
│   │   │   │   ├── fia-2026-competition-visa.pdf
│   │   │   │   ├── fia-2026-event-notes.pdf
│   │   │   │   ├── fia-pit-index.json
│   │   │   │   ├── pit-profile.json
│   │   │   │   ├── map.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   ├── sessions/
│   │   │   │   ├── 2026/
│   │   │   │   │   ├── car-data.json
│   │   │   │   │   ├── laps.json
│   │   │   │   │   ├── location.json
│   │   │   │   │   ├── pit.json
│   │   │   │   │   ├── reference-lap.json
│   │   │   │   │   └── session.json
│   │   │   │   └── source.json  # 年份、来源与文件校验值
│   │   │   └── source.json  # 年份、来源与文件校验值
│   │   └── circuit.json  # 本站唯一运行数据入口
│   └── catalog.json
├── vehicles/  # 车型专属原始模型与绑定配置
│   └── rb22/
│       ├── aero/
│       │   └── wing-pressure.json
│       ├── instruments/
│       │   └── plan-view.json
│       ├── rig/
│       │   ├── cameras.json  # T-Cam 外壳范围、镜头与头盔眼位
│       │   ├── airflow-boundary.json  # 距离体网格与活动翼变换
│       │   ├── active-wings.json
│       │   ├── suspension.json
│       │   ├── wheels.json
│       │   ├── wing-actuators.json  # 连杆完整组件与两端归属
│       │   └── wing-hinges.json     # 前翼双侧与后翼共轴开闭参数
│       └── sources/
│           ├── UPSTREAM-CREDITS.md
│           ├── rb22-community.glb
│           └── sketchfab-metadata.json
├── references/  # 跨赛道、跨车型上游资料与许可证
│   ├── circuits/  # 跨赛道参考资料
│   │   ├── annotations/
│   │   │   ├── LICENSE
│   │   │   └── catalog.json  # 上游跨站地图注记
│   │   ├── layouts/
│   │   │   ├── LICENSE-layout.md
│   │   │   └── f1-circuits.geojson
│   │   └── terrain/
│   │       ├── FIA-2023-circuits.pdf
│   │       └── FIA-2026-circuits.pdf
│   └── vehicle-dynamics/
│       ├── Dallara_F308_制造商车主手册.pdf
│       ├── TUM_OCD_LICENSE
│       ├── TUM_OCD_generic_double_track_MF52.json
│       ├── TUM_racecar.ini
│       ├── TUM_trajectory_LICENSE
│       ├── fastest-lap_LICENSE
│       ├── fastest-lap_mercedes-2020-catalunya.xml
│       └── sources.json
├── src/  # 应用源码
│   ├── app/
│   │   ├── App.tsx
│   │   └── CircuitSession.ts
│   ├── scene/
│   │   ├── airflow/
│   │   │   ├── Airflow.ts
│   │   │   ├── DistanceBoundary.ts
│   │   │   ├── FlowBoundary.ts
│   │   │   ├── FlowClearance.ts
│   │   │   ├── FlowLayout.ts
│   │   │   ├── FlowProtocol.ts
│   │   │   ├── FlowSolver.ts
│   │   │   ├── RibbonFrame.ts
│   │   │   └── flow.worker.ts
│   │   ├── camera/
│   │   │   ├── CameraMotion.ts  # 镜头运动采样与场景深度编码
│   │   │   ├── ChaseMount.ts  # 车尾跟随与相对视角
│   │   │   ├── LensRain.ts  # 镜片水珠、撞击与残留水膜
│   │   │   ├── WetBlur.ts  # 湿地与镜片共用的低分辨率模糊
│   │   │   ├── WetOptics.ts  # 湿地反射、局部折射与散射
│   │   │   ├── CameraOptics.ts  # 镜头调色、面罩遮挡与折射
│   │   │   ├── HelmetMount.ts  # 座舱眼位锚定
│   │   │   └── HelmetLook.ts  # 头盔鼠标转头、阻尼与总角度限位
│   │   ├── effects/
│   │   │   ├── Rain.ts  # 空中雨线、路面落点和二次溅水
│   │   │   ├── RainFrame.ts  # 车身与镜片的相对来流和惯性
│   │   │   ├── SkidSparks.ts
│   │   │   └── TyreSmoke.ts
│   │   ├── environment/
│   │   │   ├── TrackMaterials.ts  # 近景贴图及材质光照
│   │   │   ├── TrackShadows.ts  # 赛道设施局部阴影缓存
│   │   │   ├── WetRoad.ts  # 湿柏油、水膜与雨滴涟漪
│   │   │   ├── Daylight.ts  # 太阳光、天空反射、局部阴影与分辨率调节
│   │   │   ├── Scenery.ts  # 环境装配、边线与资源释放
│   │   │   ├── Landscape.ts  # 赛道环境、护墙和维修区采样
│   │   │   ├── RoadCut.ts  # 避让主赛道和维修区，保留跨线桥净空
│   │   │   ├── landscape.worker.ts  # 异步生成地形、缓冲区和赛道防护设施
│   │   │   ├── StartGantry.ts  # 发车架、五组红灯与预备面板
│   │   │   ├── Facades.ts  # 远景建筑立面图集与贴片
│   │   │   ├── BuildingStrip.ts  # 建筑连续截面、墙面和封边
│   │   │   └── CircuitBuildings.ts  # 维修楼、看台与龙门架
│   │   ├── pressure/
│   │   │   ├── PressureMap.ts
│   │   │   └── WingPressure.ts
│   │   ├── vehicle/
│   │   │   ├── ActiveWings.ts
│   │   │   ├── BodyWeather.ts  # 车身挂水和分轮污迹
│   │   │   ├── CameraHousing.ts
│   │   │   ├── CarMotion.ts  # 车身、悬挂和车轮同步插值
│   │   │   ├── MirrorGlare.ts
│   │   │   ├── RearLight.ts
│   │   │   ├── SteeringControls.ts  # 旋钮材质与独立刻度盘
│   │   │   ├── SuspensionLinks.ts
│   │   │   ├── TyreView.ts
│   │   │   └── WheelEffects.ts
│   │   ├── FrameBudget.ts  # 根据帧间隔调整场景分辨率
│   │   └── Inspector.ts
│   ├── simulation/
│   │   ├── driving/
│   │   │   ├── StartSequence.ts  # 发车灯序与反应计时
│   │   │   ├── Cruise.ts
│   │   │   ├── DriverMemory.ts
│   │   │   ├── KerbLine.ts  # 斯帕走线优化与候选策略计时
│   │   │   ├── LapLearning.ts
│   │   │   ├── RacingLine.ts
│   │   │   └── lap.worker.ts
│   │   └── vehicle/
│   │       ├── ActiveAero.ts
│   │       ├── AeroPlatform.ts
│   │       ├── Conditions.ts  # 天气预设与水膜抓地力
│   │       ├── Atmosphere.ts  # 赛道高程与标准大气密度
│   │       ├── Gearbox.ts
│   │       ├── LateralDynamics.ts
│   │       ├── PlankContact.ts
│   │       ├── Suspension.ts
│   │       ├── Tyre.ts
│   │       └── TyreCompound.ts
│   ├── tracks/
│   │   ├── generated/
│   │   │   └── circuit-summaries.json
│   │   ├── BrakingBoards.ts
│   │   ├── CircuitData.ts
│   │   ├── CircuitLoader.ts
│   │   ├── CircuitRegistry.ts
│   │   ├── CircuitSchema.ts
│   │   ├── RoadSpline.ts
│   │   ├── CircuitTrack.ts
│   │   ├── DrivingProfile.ts
│   │   ├── PitLane.ts
│   │   ├── SurfaceMaterial.ts  # 渲染材质和表面分类
│   │   ├── TrackBarriers.ts  # 近场护墙、固定设施和路牌碰撞
│   │   └── TrackSurface.ts
│   ├── ui/
│   │   ├── controls/
│   │   │   ├── Conditions.tsx  # 天气选择
│   │   │   ├── GridStart.tsx  # 离合输入与抢跑重试
│   │   │   ├── Controls.tsx
│   │   │   └── VehicleStatus.tsx
│   │   ├── hud/
│   │   │   ├── AeroTelemetry.tsx
│   │   │   ├── BroadcastDial.tsx
│   │   │   ├── CircuitBroadcast.tsx
│   │   │   ├── LiveTelemetry.tsx
│   │   │   ├── TelemetryPlot.tsx
│   │   │   └── TrackMapLayout.ts
│   │   ├── navigation/
│   │   │   ├── Brand.tsx
│   │   │   └── TrackPicker.tsx
│   │   ├── telemetry/
│   │   │   └── TelemetryStore.ts
│   │   └── timing/
│   │       ├── CornerReview.tsx
│   │       ├── LapCount.tsx
│   │       └── SectorHistory.tsx
│   ├── main.tsx
│   └── style.css
├── public/  # 浏览器静态资源
│   ├── materials/  # 赛道近景材质贴图
│   └── vehicles/  # 车型专属原始模型与绑定配置
│       └── rb22/
│           ├── airflow-boundary.bin  # 车身及活动翼距离体
│           ├── manifest.json
│           ├── model.glb
│           ├── rb22-led-mask.png
│           └── rb22-led-optics.png
├── scripts/  # 数据和资源构建工具
│   ├── circuits/  # 跨赛道参考资料
│   │   ├── archive-sources.py
│   │   ├── index-source-documents.py
│   │   ├── build-road.py
│   │   ├── build-trackside.py
│   │   ├── runoff.py  # 断面配准、地表分带和护墙间距
│   │   ├── fetch-landscape.py
│   │   ├── fetch-trackside.py
│   │   ├── build-circuits.mjs
│   │   ├── build-pace-benchmark.py
│   │   ├── fetch-circuit-terrain.py
│   │   ├── fetch-elevation.py
│   │   ├── fetch-markings.py
│   │   └── fetch-pit-lanes.py
│   ├── vehicles/  # 车型专属原始模型与绑定配置
│   │   ├── build-airflow-boundary.py
│   │   ├── build-plan-view.mjs
│   │   ├── build-suspension-rig.mjs
│   │   ├── build-wheel-rig.mjs
│   │   ├── build-wing-rig.py
│   │   └── prepare-model.mjs
│   └── requirements.txt
├── tests/  # 按职责分组的基础测试与手动跑圈入口
│   ├── architecture/
│   │   ├── architecture.test.mjs
│   │   ├── architecture.ts
│   │   ├── bundle-boundary.test.mjs
│   │   └── source-archives.test.mjs
│   ├── driving/
│   │   ├── chicane.ts
│   │   ├── grid-start.test.mjs
│   │   ├── grid-start.ts
│   │   ├── driving.test.mjs
│   │   └── driving.ts
│   ├── learning/
│   │   ├── learning.test.mjs
│   │   └── learning.ts
│   ├── manual/
│   │   ├── active-wings.html  # 基础／直道模式实模对照
│   │   ├── airflow-benchmark.mjs  # 实模求解耗时基准
│   │   └── airflow.html           # 浏览器开关、机位与帧时间对照
│   ├── runners/
│   │   ├── circuits.ts
│   │   ├── reference-lap.ts
│   │   ├── run-circuits.mjs
│   │   └── run-reference-lap.mjs
│   ├── vehicle/
│   │   ├── model.test.mjs
│   │   ├── physics.test.mjs
│   │   ├── physics.ts
│   │   ├── tyre-controls.test.mjs
│   │   ├── tyre-controls.ts
│   │   ├── tyre-effects.test.mjs
│   │   └── tyre-effects.ts
│   └── visualization/
│       ├── airflow-model.test.mjs  # 实模流线连续性与碰撞表面误差
│       ├── camera-housing.test.mjs
│       ├── presentation.test.mjs
│       ├── presentation.ts
│       ├── visualization.test.mjs
│       ├── visualization.ts
│       └── wing-actuators.test.mjs
├── docs/  # 来源与动力学文档
│   ├── sources.md
│   └── vehicle-dynamics.md
├── artifacts/  # 本地模型核验产物，Git 忽略
│   └── vehicles/  # 车型专属原始模型与绑定配置
│       └── rb22/
│           ├── rb22-inspection-v01.glb
│           └── inspection-manifest.json
├── README.md
├── package.json
├── package-lock.json
├── tsconfig.json
├── vite.config.ts
├── index.html
└── .gitignore
```

每站使用 `circuits/<目录名>/circuit.json` 作为正式运行入口，本站原始地图、高程和遥测位于同目录的 `sources/`。`circuits/catalog.json` 维护顺序、稳定 ID 与目录映射；选图摘要由构建脚本生成到 `src/tracks/generated/`。页面和规划 Worker 使用同一异步加载器，静态注册表供 Node 测试使用。加载器逐站精确导入 `circuits/*/circuit.json`，Vite 同时检查页面与 Worker 的模块边界；构建资产索引写入 `dist/.vite/manifest.json`。

车型原始资料和绑定位于 `vehicles/`，浏览器发布模型位于 `public/vehicles/`。`references/` 保存各站共同引用的完整上游数据及车辆动力学参考。

中心线使用米制 Y 向上坐标，`s` 是闭合主赛道里程。每站文件包含高程、左右路宽、路肩断面、维修区路径与车位、弯号及连续弯组、分段计时点和主动翼区间。维修区 `surfacePoints` 给出快车道中心线，`points` 给出车辆驶入、驶离工作区车位的路线。维修道采样编号与主赛道里程分开，限速区长度按快车道三维弧长计算。小地图跟随车辆在维修道上的实际位置。装配时，两条路径按主赛道曲线对齐并线端点，随后根据路面三角形校正高度。亚斯码头的 `pitRamp` 覆盖下穿隧道两端的坡道，保留独立高程。

[行车线](src/simulation/driving/RacingLine.ts)按当前圈已行驶距离绘制，出站圈从维修区起步，回场圈在车位结束。更新方案时复用网格和颜色缓冲区。隐藏走线后，再次开启时才绘制最新方案。

<a id="开发与验证"></a>
## 🧪 开发与验证

| 命令 | 用途 |
| --- | --- |
| `npm run dev` | 启动本地开发服务 |
| `npm run typecheck` | TypeScript 类型检查 |
| `npm run build` | 类型检查与生产构建 |
| `npm test` | [24 站维修区接地、隔墙净空与三种圈次的走线检查](tests/architecture/architecture.ts)，以及[轮胎力、悬架载荷、空力与能量收支](tests/vehicle/physics.ts)、驾驶、模型和流场回归 |
| `npm run tracks:check` | 校验 24 站 Schema 与生成索引的一致性 |
| `npm run tracks:build` | 校验独立赛道文件，生成目录与加载索引 |
| `npm run test:reference` | 从斯帕维修区出发，检查出站、计时圈、回站、过线姿态连续性及每圈方向盘反向调整次数 |
| `REFERENCE_LAPS=5 npm run test:reference` | 检查斯帕五个连续计时圈的合法性和圈速稳定性 |
| `npm run test:reference -- --bus-stop` | 比较斯帕最后两个弯的走线、用时和轮胎越线幅度 |
| `npm run test:circuits` | 手动运行全赛道进出站与跑圈检查 |
| `npm run test:circuits -- --conditions` | 24 站 × 6 种固定基准工况，自动配胎，开启轮胎磨损和 ERS 消耗，检查固定走线下的出站、计时和回站 |
| `node scripts/vehicles/calibrate-gearing.mjs` | 使用项目内公开遥测复算各挡总传动比及样本数 |
| `node scripts/vehicles/measure-aero.mjs --check` | 核对车身投影面积、侧投影中心和底板宽度分布 |

日常修改执行类型检查、构建和基础测试即可。整圈测试单独保留，按需手动运行，不纳入基础检查。

<details>
<summary><strong>数据与模型构建管线</strong></summary>


`npm run dev` 和 `npm run build` 只消费已提交的生成数据。需要重建数据时，先安装 Python 依赖：

```sh
python3 -m pip install -r scripts/requirements.txt
```

赛道修改直接写入 `circuits/<目录名>/circuit.json`，再运行 `npm run tracks:build`。也可导入外部整理完成的标准数据：

```sh
npm run tracks:build -- --import path/to/circuit.json
npm run tracks:check
```

修改中心线或路肩时，先更新对应赛道的 `sources/layout/road-control.json`。其中 `straights` 用本地米数记录平面直线的起止里程，负起点表示跨越计时线。`pitXZ` 保留维修道在原始平面坐标系中的位置，重建时随新发车线方向重新配准。主赛道在已标定的直道之间平顺连接，保留弯心和进出站口。除 Spa 的独立双维修区外，其他 23 站按实际里程平滑维修道采样，并约束接入主赛道的两端。运行 `python3 scripts/circuits/build-road.py` 后再重建周边场景。使用 `python3 scripts/circuits/build-road.py --check` 可只读校验 24 站路面。

维修区资料位于每站的 `sources/pit-lane/pit-profile.json`。门号按行驶顺序排列，换赛季时需与 FIA 维修区图一同复核车库朝向、车队分配及限速线位置。各站的资料年份、长度来源和估算范围见[维修区说明](docs/sources.md#全赛道维修区与路牌)和[逐站对照表](docs/sources.md#逐站地图匹配情况)。

更新周边场景时先运行 `python3 scripts/circuits/build-trackside.py`，再运行 `npm run tracks:build`。脚本依赖 NumPy 和 SciPy，使用本地归档重建 24 站，保留 Spa 双维修区、彩色铺装及局部墙线。草地、砂石及护墙位置由 [断面脚本](scripts/circuits/runoff.py) 离线计算，比赛说明和估算范围见[逐站来源](docs/sources.md#全赛道环境与精度)。只读复核用 `python3 scripts/circuits/build-trackside.py --check`。补齐缺失地表资料时运行 `python3 scripts/circuits/fetch-trackside.py --surfaces`，只有追加 `--refresh` 才会覆盖已有的地图快照。重新下载地形还需 Pillow。

导入文件必须符合 `CircuitData`，并匹配 `circuits/catalog.json` 中注册的 ID 与目录名。构建会检查闭合里程采样、维修区路径、弯组覆盖、分段与直道区。原始下载资料存入对应赛道的 `sources/`，地形、地图注记和维修区道路抓取脚本继续用于更新来源。

```text
scripts/circuits/fetch-trackside.py       → circuits/<赛道>/sources/layout/trackside-osm.json
scripts/circuits/fetch-trackside.py --surfaces → circuits/<赛道>/sources/layout/runoff-osm.json
scripts/circuits/fetch-landscape.py       → circuits/<赛道>/sources/elevation/landscape.json
scripts/circuits/build-road.py            → circuits/<赛道>/circuit.json
scripts/circuits/build-trackside.py       → circuits/<赛道>/circuit.json
scripts/circuits/build-circuits.mjs       → circuit-summaries.json、CircuitLoader.ts、CircuitRegistry.ts
scripts/circuits/fetch-elevation.py  → circuits/<赛道>/sources/elevation/eudem25m.json
scripts/circuits/fetch-circuit-terrain.py → circuits/<赛道>/sources/elevation/terrain.json
scripts/circuits/fetch-markings.py       → circuits/<赛道>/sources/annotations/map.json
scripts/circuits/fetch-pit-lanes.py      → circuits/<赛道>/sources/pit-lane/map.json
scripts/circuits/build-pace-benchmark.py → <指定场次目录>/benchmark.json
scripts/vehicles/prepare-model.mjs       → public/vehicles/rb22/model.glb、manifest.json
scripts/vehicles/build-plan-view.mjs     → vehicles/rb22/instruments/plan-view.json
scripts/vehicles/build-wheel-rig.mjs     → vehicles/rb22/rig/wheels.json
scripts/vehicles/build-suspension-rig.mjs → vehicles/rb22/rig/suspension.json
scripts/vehicles/build-wing-rig.py       → vehicles/rb22/rig/active-wings.json、wing-actuators.json、wing-hinges.json
scripts/vehicles/build-airflow-boundary.py → public/vehicles/rb22/airflow-boundary.bin、vehicles/rb22/rig/airflow-boundary.json
```

资料归档使用 `python3 scripts/circuits/archive-sources.py`，可加 `--circuit bahrain` 只更新一站。归档优先 2026，再按 2025、2024、2023 回退；巴林固定优先采用 2025 萨基尔。每站的五类资料由 `source.json` 记录年份、出处和 SHA-256。原始地形测量年份未知时保留空值，不使用下载年份替代。

`python3 scripts/circuits/index-source-documents.py` 提取 FIA 图中可读取的分段与维修区标记（需单独安装 `PyMuPDF`）；扫描版图纸保留原件，未提取字段不填猜测值。这两个脚本只更新 `sources/`，不会写入 `circuit.json` 或自动改变赛道模型。

高程采样按目录名调用，例如 `python3 scripts/circuits/fetch-elevation.py shanghai`。比赛基准按场次目录调用，例如 `python3 scripts/circuits/build-pace-benchmark.py circuits/spa/sources/sessions/race-pace`。

更新原始赛车模型时，将新 GLB 放到 `vehicles/rb22/sources/rb22-community.glb`，再依次执行 `npm run model:build`、`npm run rig:build`、`node scripts/vehicles/build-suspension-rig.mjs`（重建底板探针与悬架连杆）和 `python3 scripts/vehicles/build-wing-rig.py`（重建翼面分片）、`python3 scripts/vehicles/build-airflow-boundary.py`（重建烟流距离场），最后运行 `node scripts/vehicles/build-plan-view.mjs` 同步俯视状态图。

模型预处理同时输出 `artifacts/vehicles/rb22/rb22-inspection-v01.glb` 与 `inspection-manifest.json`，用于本地核验。

模型处理使用 glTF Transform、meshoptimizer 和 glTF Validator；赛道处理使用 Node.js 与 Python。

</details>

## 作者

**Michael** · 项目设计与驾驶体验<br>
**OpenAI Codex** · 开发协作
