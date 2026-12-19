import { useEffect, useState, useSyncExternalStore } from 'react'
import { useNavigate } from 'react-router-dom'
import StepIndicator from '../components/StepIndicator'
import { AddSquareIcon, ArrowDownIcon, DotsVerticalIcon, DownloadIcon, HouseIcon, ShareIcon } from '../components/icons'
import { detectPlatform, installState, promptInstall, setOnboarding, subscribeInstall, type Platform } from '../lib/install'
import { useMe } from '../lib/users-context'
import { useTone } from '../lib/theme'

// Visual: telas/InstalarIphone.dc.html e telas/InstalarAndroid.dc.html (passo 1 de 2).
export default function Instalar() {
  const me = useMe()
  const tone = useTone()
  const navigate = useNavigate()
  const [platform, setPlatform] = useState<Platform>(detectPlatform)
  const install = useSyncExternalStore(subscribeInstall, installState)

  // instalou pelo Chrome (botão ou menu): segue para os avisos
  useEffect(() => {
    if (install === 'installed') navigate('/avisos', { replace: true })
  }, [install, navigate])

  async function installNow() {
    if ((await promptInstall()) === 'accepted') navigate('/avisos', { replace: true })
  }

  function later() {
    setOnboarding({ installSkipped: true })
    navigate('/', { replace: true })
  }

  const ios = platform === 'ios'
  const chip = { color: tone(me).fg, background: tone(me).bg }

  return (
    <main className="onb page-enter">
      <StepIndicator step={1} color={tone(me).solid} />

      <div>
        <h1 className="onb-title">{ios ? 'Coloque a Casinha na tela de início' : 'Instale a Casinha no celular'}</h1>
        <p className="onb-lead">
          {ios
            ? 'No iPhone, os avisos de tarefa nova só funcionam com o app instalado.'
            : 'Ela abre como um app, direto da tela inicial, sem a barra do navegador.'}
        </p>
      </div>

      <div className="onb-platform">
        <span className="onb-chip" style={chip}>
          {ios ? 'iPhone · Safari' : 'Android · Chrome'}
        </span>
        <button type="button" className="onb-switch" style={{ color: tone(me).fg }} onClick={() => setPlatform(ios ? 'android' : 'ios')}>
          {ios ? 'Uso Android' : 'Uso iPhone'}
        </button>
      </div>

      {ios ? (
        <ol className="onb-ios-steps">
          <li className="onb-ios-step">
            <span className="onb-num">1</span>
            <div className="onb-ios-text">
              <div className="onb-ios-title">Toque em Compartilhar</div>
              <div className="onb-ios-hint">Fica na barra de baixo do Safari</div>
            </div>
            <span className="onb-tile" style={chip}>
              <ShareIcon />
            </span>
          </li>
          <li className="onb-ios-step">
            <span className="onb-num">2</span>
            <div className="onb-ios-text">
              <div className="onb-ios-title">Escolha “Adicionar à Tela de Início”</div>
              <div className="onb-ios-menu">
                Adicionar à Tela de Início <AddSquareIcon />
              </div>
            </div>
          </li>
          <li className="onb-ios-step">
            <span className="onb-num">3</span>
            <div className="onb-ios-text">
              <div className="onb-ios-title">Abra pelo novo ícone</div>
              <div className="onb-ios-hint">E entre de novo com a sua senha</div>
            </div>
            <span className="onb-tile onb-app-icon">
              <HouseIcon size={28} />
            </span>
          </li>
        </ol>
      ) : (
        <>
          {install === 'available' && (
            <div className="onb-card onb-install">
              <span className="onb-app-icon onb-app-icon-lg">
                <HouseIcon size={40} />
              </span>
              <div className="onb-install-name">Casinha</div>
              <button type="button" className="btn-primary onb-install-btn" style={{ background: tone(me).solid }} onClick={installNow}>
                <DownloadIcon />
                Instalar app
              </button>
              <div className="onb-install-hint">O Chrome confirma em seguida.</div>
            </div>
          )}
          <div className="onb-card onb-manual">
            <div className="onb-manual-title">{install === 'available' ? 'O botão não apareceu?' : 'Pelo menu do Chrome'}</div>
            <div className="onb-manual-step">
              <span className="onb-num onb-num-sm">1</span>
              <span className="onb-manual-text">Toque no menu do Chrome</span>
              <span className="onb-manual-icon">
                <DotsVerticalIcon />
              </span>
            </div>
            <div className="onb-manual-step">
              <span className="onb-num onb-num-sm">2</span>
              <span className="onb-manual-text">Escolha “Instalar app” ou “Adicionar à tela inicial”</span>
            </div>
          </div>
        </>
      )}

      <div className="onb-spacer" />
      <div className="onb-actions">
        <button type="button" className="btn-primary" onClick={() => navigate('/avisos', { replace: true })}>
          Já instalei
        </button>
        <button type="button" className="onb-later" onClick={later}>
          Fazer isso depois
        </button>
      </div>
      {ios && (
        <div className="onb-share-hint" style={{ color: tone(me).fg }}>
          <span>Compartilhar fica aqui embaixo</span>
          <ArrowDownIcon />
        </div>
      )}
    </main>
  )
}
