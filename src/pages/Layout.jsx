import { useEffect, useRef, useState } from 'react'
import Navbar from '../components/Navbar'
import Sidebar from '../components/Sidebar'
import { Outlet, useLocation } from 'react-router-dom'

const Layout = () => {
    const [isSidebarOpen, setIsSidebarOpen] = useState(false)
    const content = useRef(null)
    const { pathname } = useLocation()
    useEffect(() => { content.current.scrollTop = 0 }, [pathname])
    return (
        <div className="workspace-shell flex">
            <Sidebar isSidebarOpen={isSidebarOpen} setIsSidebarOpen={setIsSidebarOpen} />
            <div className="flex-1 min-w-0 flex flex-col h-dvh">
                <Navbar isSidebarOpen={isSidebarOpen} setIsSidebarOpen={setIsSidebarOpen} />
                <main ref={content} className="flex-1 min-h-0 p-4 sm:p-6 xl:p-8 overflow-y-auto">
                    <Outlet />
                </main>
            </div>
        </div>
    )
}

export default Layout
