; electron-builder's guided installer starts from the choice of users: open it with a welcome page,
; which is also where the side image appears. Updates skip it.
!macro customWelcomePage
  !insertmacro skipPageIfUpdated
  !insertmacro MUI_PAGE_WELCOME
!macroend
