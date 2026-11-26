import { Database, Download, FolderOpen, RefreshCw, Settings2 } from 'lucide-react'
import { PageHeading } from '../components/UI'

const officialDatasetUrl = 'https://www.research-collection.ethz.ch/entities/researchdata/e629726a-b4df-4e4e-8474-9eb44eef98e2'
const officialRepositoryUrl = 'https://github.com/taeinkwon/h2odataset'

export default function MissingH2O({ onRefresh }: { onRefresh?: () => void }) {
  return <>
    <PageHeading title="H2O 数据尚未安装" description="当前仓库只包含可视化平台和转换工具，不附带 H2O 原始视频，也不再使用旧的合成 Demo 代替真实数据。"
      action={onRefresh && <button className="button" onClick={onRefresh}><RefreshCw size={16} />重新扫描</button>} />
    <section className="panel dataset-setup">
      <div className="dataset-setup-intro"><span><Database size={25} /></span><div><h2>安装真实 H2O 数据后即可开始分析</h2><p>请从官方页面取得数据，使用仓库内的适配器转换，再将输出放入本地资料库。视频和标注只保存在你的电脑上，不会上传到 GitHub。</p></div></div>
      <div className="setup-steps">
        <article><span className="setup-step-icon"><Download size={19} /></span><div><small>步骤 1</small><h3>下载官方数据</h3><p>进入 ETH Zurich 数据页面，阅读许可并访问文件。建议先下载一个 subject 的 ego 数据进行测试。</p><div className="setup-links"><a className="button primary-setup-link" href={officialDatasetUrl} target="_blank" rel="noreferrer">H2O 官方下载页面</a><a className="button" href={officialRepositoryUrl} target="_blank" rel="noreferrer">官方说明</a></div></div></article>
        <article><span className="setup-step-icon"><Settings2 size={19} /></span><div><small>步骤 2</small><h3>运行项目适配器</h3><p>在项目根目录运行下面的命令。把路径和序列编号替换成你自己的数据。</p><pre><code>{`py tools\\adapters\\h2o\\run_h2o_adapter.py \`
  --source "<H2O cam4 文件夹>" \`
  --output "local-data\\h2o\\<sequence-id>" \`
  --sequence-id "<sequence-id>"`}</code></pre></div></article>
        <article><span className="setup-step-icon"><FolderOpen size={19} /></span><div><small>步骤 3</small><h3>重新启动平台</h3><p>确认每个转换目录包含 <code>manifest.json</code>、<code>video.mp4</code>、NPZ 文件和 <code>actions.json</code>，然后重新运行：</p><pre><code>npm run dev</code></pre></div></article>
      </div>
      <footer className="dataset-license"><strong>数据许可提示</strong><span>H2O 官方页面标注为 Creative Commons Attribution-NonCommercial 4.0。下载、共享和使用前请核对并遵守官方许可。</span></footer>
    </section>
  </>
}
