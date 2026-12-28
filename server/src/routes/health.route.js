import {Router} from 'express'

const router = Router()

router.route('/').get(async (req,res)=>{
    return res.status(200).json({
        success:true,
        message:"Health check is Ok"
    })
})

export default router